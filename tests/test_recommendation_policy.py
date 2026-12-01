"""Policy and full generation tests use synthetic evidence, never production approvals."""
import copy,json,os,sys,unittest
from datetime import datetime,timezone
from types import SimpleNamespace
from unittest.mock import patch
from fastapi import HTTPException
from src.api.recommendation_policy import candidates,open_slots,select_scope,verified_relations,check_budget
from src.api import public_itinerary as api

def fact(**extra):
    return {"status":"verified","verifiedAt":"2020-01-01T00:00:00+00:00",
            "reviewBy":"2099-01-01T00:00:00+00:00","sourceUrl":"https://official.example.test/proof",**extra}
def place(identity="poi:1",artist_id=1,cost=10000):
    return {"id":identity,"name":"검증 시험 장소","address":"서울 시험 주소","lat":37.5,"lon":127.0,"artist":"",
      "sourceUrl":"https://official.example.test/place","visibility":"PUBLIC",
      "openingHours":fact(weekly={str(d):[[540,1200]] for d in range(7)},dateOverrides={}),
      "cost":fact(amountKrw=cost,scope="per_person_visit",evidence="합성 시험용 1인 방문비"),
      "artistEvidence":[fact(artistId=artist_id,contentId=10,poiId=identity,action="CONTENT_VISIT",
         artistEvidence="공식 가수 신원 확인 부분",placeEvidence="주소와 점포 확인 부분",
         actionEvidence="방문 행동 확인 부분",locator="00:10-00:30")]}
def request(**changes):
    return api.PublicItineraryRequest(**{"artists":["표시 이름"],"artistIds":[1],"visitDate":"2026-10-26",
       "regions":["서울"],"budget":{"min":0,"max":30000},**changes})
class RecommendationPolicyTests(unittest.TestCase):
    def test_names_never_match(self):
        self.assertFalse(candidates(request(artistIds=[17]),{"poi:1":place()}))
    def test_group_never_inherits_to_member(self):
        self.assertFalse(verified_relations(place(),[38]))
    def test_url_alone_is_not_evidence(self):
        p=place();del p["artistEvidence"][0]["actionEvidence"]
        self.assertFalse(candidates(request(),{"poi:1":p}))
    def test_wrong_branch_is_rejected(self):
        p=place();p["artistEvidence"][0]["poiId"]="poi:2"
        self.assertFalse(candidates(request(),{"poi:1":p}))
    def test_expired_or_revoked_relation(self):
        for change in [{"status":"revoked"},{"reviewBy":"2021-01-01T00:00:00Z"}]:
            p=place();p["artistEvidence"][0].update(change)
            self.assertFalse(candidates(request(),{"poi:1":p}))
    def test_holiday_overrides_weekly_opening(self):
        p=place();p["openingHours"]["dateOverrides"]["2026-10-26"]=[]
        self.assertEqual(open_slots(p,"2026-10-26"),[])
    def test_only_holidays_and_hours_gate_visit(self):
        p=place();p.update(reservationRequired=True,lastOrder="08:00",popupEnded=True)
        self.assertEqual(open_slots(p,"2026-10-26"),["morning","afternoon","evening"])
    def test_partial_hours_filter_exact_slots(self):
        p=place();p["openingHours"]["weekly"]["0"]=[[780,800],[1080,1110]]
        self.assertEqual(open_slots(p,"2026-10-26"),["evening"])
    def test_unknown_hours_do_not_mean_open(self):
        p=place();del p["openingHours"]["weekly"]["0"]
        self.assertFalse(open_slots(p,"2026-10-26"))
    def test_unverified_hours_or_cost_excluded(self):
        for key in ["openingHours","cost"]:
            p=place();p[key]["status"]="pending"
            self.assertFalse(candidates(request(),{"poi:1":p}))
    def test_unknown_and_over_budget_costs_excluded(self):
        for value in [None,True,40000]:
            p=place();p["cost"]["amountKrw"]=value
            self.assertFalse(candidates(request(),{"poi:1":p}))
    def test_consent_not_needed_for_verified_artist(self):
        allowed,general,_=select_scope(request(),{"poi:1":place()})
        self.assertTrue(allowed);self.assertFalse(general)
    def test_no_automatic_general_fallback(self):
        with self.assertRaises(HTTPException) as e:
            select_scope(request(artistIds=[38]),{"poi:1":place()})
        self.assertEqual(e.exception.detail["code"],"consent_required")
    def test_explicit_general_still_checks_time_and_budget(self):
        req=request(artistIds=[38],acknowledgeUnverifiedConditions=True)
        p=place();allowed,general,_=select_scope(req,{"poi:1":p})
        self.assertTrue(allowed);self.assertTrue(general)
        p["cost"]["amountKrw"]=40000
        self.assertFalse(select_scope(req,{"poi:1":p})[0])
        p["cost"]["amountKrw"]=10000;p["openingHours"]["dateOverrides"][req.visitDate]=[]
        self.assertFalse(select_scope(req,{"poi:1":p})[0])
    def test_budget_checks_whole_course(self):
        p=place();p.update(allowedSlots=["morning","afternoon"],visitCostKrw=20000)
        q={**p,"id":"poi:2"}
        plan=api.ground_plan({"itinerary":[{"morning":{"places":[{"poiId":"poi:1"}]},"afternoon":{"places":[{"poiId":"poi:2"}]}}]},
                            {"poi:1":p,"poi:2":q},strict=True)
        self.assertEqual(check_budget(plan,{"min":0,"max":30000}),(False,40000))
    def test_generated_slot_outside_hours_rejected(self):
        p=place();p.update(allowedSlots=["afternoon"],visitCostKrw=10000)
        plan=api.ground_plan({"itinerary":[{"morning":{"places":[{"poiId":"poi:1"}]}}]},{"poi:1":p},strict=True)
        self.assertEqual(plan["resolvedMarkerCount"],0)
    def test_invalid_budget_and_missing_date(self):
        for req in [request(visitDate=None),request(budget={"min":True,"max":20}),request(budget={"min":20,"max":10})]:
            with self.assertRaises(HTTPException):api.validate_preferences(req)
    def test_name_only_selection_rejected(self):
        with self.assertRaises(HTTPException):api.validate_preferences(request(artistIds=[]))

    def generate(self,initial,current,raw,req=None):
        req=req or request()
        response=SimpleNamespace(usage=object(),choices=[SimpleNamespace(message=SimpleNamespace(content=json.dumps(raw)))])
        create=unittest.mock.Mock(return_value=response)
        client=SimpleNamespace(close=lambda:None,chat=SimpleNamespace(completions=SimpleNamespace(create=create)))
        with patch.dict(os.environ,{"GROQ_API_KEY":"synthetic", "KRIDE_AI_MODEL":"synthetic"}),patch.dict(sys.modules,{"groq":SimpleNamespace(Groq=lambda **kw:client, APIError=RuntimeError)}),\
             patch.object(api,"public_catalog",side_effect=[initial,current]),patch.object(api,"validate_signing_configuration"),\
             patch.object(api.ai_runtime,"model_settings",return_value=("synthetic",100)),patch.object(api,"reserve_budget",return_value="r"),\
             patch.object(api,"record_usage",return_value={"inputTokens":1}),patch.object(api,"issue_context",return_value={}):
            result=api.generate_public(req,"7")
        return result,json.loads(create.call_args.kwargs["messages"][1]["content"])
    def test_prompt_only_contains_filtered_candidates(self):
        p=place();wrong=place("poi:2",38);expensive=place("poi:3",1,50000)
        result,prompt=self.generate({"poi:1":p,"poi:2":wrong,"poi:3":expensive},{"poi:1":p},
            {"itinerary":[{"morning":{"places":[{"poiId":"poi:1"}]}}]})
        self.assertEqual([r["poiId"] for r in prompt["candidates"]],["poi:1"])
        self.assertEqual(result["resolvedMarkerCount"],1)
    def test_recheck_revoked_relation_after_generation(self):
        p=place();q=copy.deepcopy(p);q["artistEvidence"][0]["status"]="revoked"
        result,_=self.generate({"poi:1":p},{"poi:1":q},{"itinerary":[{"morning":{"places":[{"poiId":"poi:1"}]}}]})
        self.assertEqual(result["resolvedMarkerCount"],0)
    def test_recheck_hours_and_cost_after_generation(self):
        for field in ["cost","openingHours"]:
            p=place();q=copy.deepcopy(p);q[field]["status"]="revoked"
            result,_=self.generate({"poi:1":p},{"poi:1":q},{"itinerary":[{"morning":{"places":[{"poiId":"poi:1"}]}}]})
            self.assertFalse(result["itinerary"])
    def test_final_course_over_budget_is_not_returned(self):
        p=place(cost=20000);q=place('poi:2',cost=20000)
        result,_=self.generate({'poi:1':p,'poi:2':q},{'poi:1':p,'poi:2':q},
          {'itinerary':[{'morning':{'places':[{'poiId':'poi:1'}]},'afternoon':{'places':[{'poiId':'poi:2'}]}}]})
        self.assertEqual(result['visitCostTotalKrw'], 20000)
        self.assertEqual(result['resolvedMarkerCount'], 1)
        self.assertEqual(result['generationSource'], 'verified_fallback')
    def test_other_region_cannot_block_requested_region_fallback(self):
        p=place();p['address']='부산 시험 주소'
        q=place('poi:2',artist_id=38)
        with self.assertRaises(HTTPException):
            select_scope(request(),{'poi:1':p,'poi:2':q})
        allowed,general,_=select_scope(request(acknowledgeUnverifiedConditions=True),{'poi:1':p,'poi:2':q})
        self.assertEqual(list(allowed),['poi:2']);self.assertTrue(general)
    def test_new_db_facts_do_not_change_immutable_search_index_contract(self):
        from src.api.public_search import search_public
        indexed={'id':'curated:one','catalogSha256':'fixture-sha'}
        with patch('src.api.multilingual_catalog.search_reviewed',return_value=[]) as search:
            search_public(None,None,{'curated:one':indexed,'poi:1':place()},'서울','fixture-model')
            self.assertEqual(search.call_args.args[2],{'curated:one':indexed})
    def test_no_paid_call_when_no_verified_candidates(self):
        with patch.object(api,"public_catalog",return_value={"poi:1":place(cost=50000)}),\
             patch.object(api,"validate_signing_configuration"),patch.object(api,"reserve_budget") as paid:
            result=api.generate_public(request(),"7")
            self.assertEqual(result["status"],"empty_candidates");paid.assert_not_called()

def pending(identity="poi:9",weekly=None):
    """PENDING public-data hours: status unverified, cost unknown (V128 pending_visit_catalog)."""
    return {"id":identity,"name":"확인 전 장소","address":"서울 확인 전 주소","lat":37.5,"lon":127.0,"artist":"",
      "visibility":"PUBLIC","visitStatus":"unverified","sourceUrl":"https://www.data.go.kr/data/15111405/fileData.do",
      "openingHours":{"status":"unverified","sourceUrl":"https://www.data.go.kr/data/15111405/fileData.do",
        "weekly":weekly or {str(d):[[540,1200]] for d in range(7)},"dateOverrides":{}},
      "cost":{"status":"unknown"},"artistEvidence":[]}
class PendingVisitPolicyTests(unittest.TestCase):
    def general_request(self,**c):
        return request(artists=[],artistIds=[],**c)
    def test_pending_never_used_without_explicit_consent(self):
        self.assertFalse(candidates(self.general_request(),{"poi:9":pending()}))
        with self.assertRaises(HTTPException) as e:
            select_scope(self.general_request(),{"poi:9":pending()})
        self.assertEqual(e.exception.detail["code"],"consent_required")
    def test_consent_admits_pending_with_unknown_cost_and_marks_it(self):
        allowed,general,unverified=select_scope(self.general_request(acknowledgeUnverifiedConditions=True),{"poi:9":pending()})
        self.assertEqual(list(allowed),["poi:9"]);self.assertTrue(unverified);self.assertFalse(general)
        self.assertEqual(allowed["poi:9"]["visitStatus"],"unverified");self.assertIsNone(allowed["poi:9"]["visitCostKrw"])
    def test_pending_closed_day_and_hours_still_exclude(self):
        closed=pending(weekly={str(d):[] for d in range(7)})
        req=self.general_request(acknowledgeUnverifiedConditions=True)
        self.assertFalse(candidates(req,{"poi:9":closed},unverified=True))
        evening_only=pending(weekly={str(d):[[1000,1200]] for d in range(7)})
        self.assertEqual(candidates(req,{"poi:9":evening_only},unverified=True)["poi:9"]["allowedSlots"],["evening"])
    def test_enough_verified_places_never_mix_in_pending(self):
        verified={f"poi:{i}":place(f"poi:{i}") for i in range(1,4)}
        req=request(acknowledgeUnverifiedConditions=True)
        allowed,_,unverified=select_scope(req,{**verified,"poi:9":pending()})
        self.assertNotIn("poi:9",allowed);self.assertFalse(unverified)
    def test_few_verified_places_are_topped_up_only_with_consent(self):
        cat={"poi:1":place(),"poi:9":pending()}
        allowed,_,unverified=select_scope(self.general_request(),cat)
        self.assertEqual(list(allowed),["poi:1"]);self.assertFalse(unverified)
        allowed,_,unverified=select_scope(self.general_request(acknowledgeUnverifiedConditions=True),cat)
        self.assertEqual(set(allowed),{"poi:1","poi:9"});self.assertTrue(unverified)
    def test_artist_course_is_not_topped_up_with_unrelated_pending_places(self):
        allowed,general,unverified=select_scope(request(acknowledgeUnverifiedConditions=True),{"poi:1":place(),"poi:9":pending()})
        self.assertEqual(list(allowed),["poi:1"]);self.assertFalse(general);self.assertFalse(unverified)
    def test_budget_with_unknown_cost_checks_only_known_part_against_max(self):
        known={"visitCostKrw":20000};unknown={"visitCostKrw":None}
        plan=lambda *ps:{"itinerary":[{"morning":{"places":list(ps)},"afternoon":{"places":[]},"evening":{"places":[]}}]}
        self.assertEqual(check_budget(plan(known,unknown),{"min":30000,"max":30000}),(True,20000))
        self.assertEqual(check_budget(plan({"visitCostKrw":40000},unknown),{"min":0,"max":30000}),(False,40000))
        self.assertEqual(check_budget(plan(unknown),{"min":0,"max":30000}),(True,0))
    def test_pending_feed_is_only_added_on_request_and_never_overrides_verified(self):
        from src.api import public_search
        feed={"data":[{**pending("poi:1"),"name":"덮어쓰기 시도"},pending("poi:9")]}
        class R:
            def raise_for_status(self):pass
            def json(self):return feed
        public_search._pending_cache.update(base=None,at=0.0,rows={})
        with patch.object(public_search,"_public_catalog",return_value={"poi:1":place()}),\
             patch.dict(os.environ,{"KRIDE_PUBLIC_CATALOG_URL":"http://spring"}),\
             patch.object(public_search.httpx,"get",return_value=R()) as get:
            self.assertEqual(set(public_search.public_catalog()),{"poi:1"});get.assert_not_called()
            both=public_search.public_catalog(include_unverified=True)
            self.assertEqual(set(both),{"poi:1","poi:9"});self.assertEqual(both["poi:1"]["name"],"검증 시험 장소")
            get.assert_called_once_with("http://spring/api/v1/tour/recommendation-catalog/pending",timeout=8)
if __name__=="__main__":unittest.main()


class FeasibleCourseUnknownCostTests(unittest.TestCase):
    def test_unknown_cost_place_makes_course_feasible_only_with_it(self):
        from src.api.recommendation_policy import find_feasible_course
        known = {"id": "poi:1", "allowedSlots": ["morning"], "visitCostKrw": 1000}
        pending = {"id": "poi:2", "allowedSlots": ["afternoon"], "visitCostKrw": None}
        plan = find_feasible_course([known, pending], {"min": 5000, "max": 10000})
        self.assertIsNotNone(plan)
        chosen = {s["places"][0]["poiId"] for k, s in plan["itinerary"][0].items() if k != "day"}
        self.assertIn("poi:2", chosen)
        # An all-known course below the minimum is still rejected.
        self.assertIsNone(find_feasible_course([known], {"min": 5000, "max": 10000}))


class CourseThemeTests(unittest.TestCase):
    """서울 성지순례/맛집투어/자연·힐링이 같은 코스가 되던 문제: 테마는 장소 종류로 고른다."""
    def req(self, purpose, ack=True):
        return request(artists=[], artistIds=[], purposes=[purpose], acknowledgeUnverifiedConditions=ack)
    def catalog(self):
        verified = {f"poi:{i}": {**place(f"poi:{i}"), "artistEvidence": [], "name": f"박물관 {i}"} for i in range(1, 4)}
        def p(i, **extra):
            return {**pending(f"poi:{i}"), **extra}
        return {**verified,
                **{f"poi:{i}": p(i, placeType="HOLY", subCategory="restaurant", name=f"식당 {i}", mediaTitle="드라마") for i in (11, 12, 13)},
                **{f"poi:{i}": p(i, placeType="HOLY", subCategory="playground", name=f"한강공원 {i}") for i in (21, 22, 23)}}
    def test_each_theme_gets_its_own_places(self):
        food, _, _ = select_scope(self.req("맛집투어"), self.catalog())
        nature, _, _ = select_scope(self.req("자연·힐링"), self.catalog())
        holy, _, _ = select_scope(self.req("성지순례"), self.catalog())
        self.assertEqual(set(food), {"poi:11", "poi:12", "poi:13"})
        self.assertEqual(set(nature), {"poi:21", "poi:22", "poi:23"})
        self.assertEqual(set(holy), {"poi:11", "poi:12", "poi:13", "poi:21", "poi:22", "poi:23"})
        self.assertNotEqual(set(food), set(nature))
    def test_without_consent_verified_places_stay(self):
        allowed, _, unverified = select_scope(self.req("맛집투어", ack=False), self.catalog())
        self.assertEqual(set(allowed), {"poi:1", "poi:2", "poi:3"}); self.assertFalse(unverified)
    def test_themed_verified_places_are_enough_on_their_own(self):
        from src.api.recommendation_policy import matches_theme
        cat = self.catalog()
        for i in (1, 2, 3):
            cat[f"poi:{i}"]["name"] = f"서울숲 {i}"
        allowed, _, unverified = select_scope(self.req("자연·힐링"), cat)
        self.assertEqual(set(allowed), {"poi:1", "poi:2", "poi:3"}); self.assertFalse(unverified)
        self.assertFalse(matches_theme({"name": "부산 산채식당"}, {"nature"}))
    def test_nature_names_include_mountains_lakes_islands_and_capes(self):
        from src.api.recommendation_policy import matches_theme
        for name in ("구담봉", "괴산호", "금당산", "합천 황매산", "비내섬", "간절곶", "탄금호 무지개길", "수주팔봉캠핑장", "순천만습지"):
            self.assertTrue(matches_theme({"name": name, "subCategory": "playground"}, {"nature"}), name)
        for name in ("부산 자갈치 시장", "일산 비버리 힐스", "여의도 금호 리첸시아", "섬진강 기차마을", "동국대학교 일산 캠퍼스"):
            self.assertFalse(matches_theme({"name": name, "subCategory": "playground"}, {"nature"}), name)
        # Food places keep the old rule: a restaurant named after a mountain is not a nature stop.
        self.assertFalse(matches_theme({"name": "금당산", "subCategory": "restaurant"}, {"nature"}))
    def test_themed_scope_too_small_for_the_trip_keeps_every_place(self):
        cat = self.catalog()
        nature_day, _, _ = select_scope(self.req("자연·힐링"), cat)
        self.assertEqual(set(nature_day), {"poi:21", "poi:22", "poi:23"})
        # 1박2일 needs 6 places: 3 nature places alone would leave day 2 empty.
        nature_trip, _, unverified = select_scope(self.req("자연·힐링"), cat, need=6)
        self.assertTrue({"poi:21", "poi:22", "poi:23"} < set(nature_trip)); self.assertTrue(unverified)
    def test_no_theme_keeps_previous_behaviour(self):
        allowed, _, unverified = select_scope(request(artists=[], artistIds=[], acknowledgeUnverifiedConditions=True), self.catalog())
        self.assertEqual(set(allowed), {"poi:1", "poi:2", "poi:3"}); self.assertFalse(unverified)

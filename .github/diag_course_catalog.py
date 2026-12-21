"""Temporary: why does the course server find no candidates? Uses the repo's own rules."""
import json, sys, types, collections
from datetime import datetime, timezone, timedelta
sys.modules['src.api.graphrag_client'] = types.SimpleNamespace(_REGION_ALIASES={'서울': ('서울',)})
sys.path.insert(0, '.')
from src.api import recommendation_policy as rp

def load(name):
    try:
        d = json.load(open(f'/tmp/{name}.json'))
    except Exception as e:
        print(name, 'unreadable', e); return None
    return d

cat = load('_api_kride_catalog')
items = (cat or {}).get('items') if isinstance(cat, dict) else None
print('web catalog keys:', list(cat.keys())[:5] if isinstance(cat, dict) else type(cat))
rows = items if isinstance(items, list) else []
for label, name in (('verified feed', '_api_v1_tour_recommendation-catalog'), ('pending feed', '_api_v1_tour_recommendation-catalog_pending'), ('legacy holy', '_api_v1_tour_holy')):
    d = load(name)
    data = d.get('data') if isinstance(d, dict) else None
    print(label, ':', type(data).__name__, len(data) if isinstance(data, list) else d if not isinstance(d, dict) else list(d.keys()))
    if isinstance(data, list) and data:
        sample = data[0]
        print('  sample keys:', sorted(sample.keys())[:25])
        seoul = [p for p in data if str(p.get('address', '')).startswith('서울')]
        oh = collections.Counter(str((p.get('openingHours') or {}).get('status')) for p in data)
        cost = collections.Counter(str((p.get('cost') or {}).get('status')) for p in data)
        rb = collections.Counter(str((p.get('openingHours') or {}).get('reviewBy'))[:10] for p in data)
        print('  seoul:', len(seoul), 'hours status:', dict(oh), 'cost status:', dict(cost))
        print('  hours reviewBy (top):', rb.most_common(5))
        print('  with artistEvidence:', sum(1 for p in data if p.get('artistEvidence')))

catalog = {p['id']: p for p in rows if isinstance(p, dict) and 'id' in p}
print('catalog served to the course server:', len(catalog), 'places')
print('  ids by kind:', collections.Counter(str(k).split(':')[0] for k in catalog))
print('  seoul:', sum(1 for p in catalog.values() if str(p.get('address','')).startswith('서울')))
print('  hours status:', collections.Counter(str((p.get('openingHours') or {}).get('status')) for p in catalog.values()))
print('  cost status:', collections.Counter(str((p.get('cost') or {}).get('status')) for p in catalog.values()))

today = datetime.now(timezone(timedelta(hours=9))).date().isoformat()
class Req:
    def __init__(self, artistIds=(), budget=(0, 2000000), purposes=()):
        self.regions=['서울']; self.artistIds=list(artistIds); self.visitDate=today
        self.budget={'min':budget[0],'max':budget[1]}; self.purposes=list(purposes)
        self.acknowledgeUnverifiedConditions=False; self.duration='당일치기'
print('visit date', today)
for label, req in (('no artist, any budget', Req()), ('no artist, budget 0-20000', Req(budget=(0,20000))), ('artist id 1', Req(artistIds=[1]))):
    exact = rp.candidates(req, catalog)
    general = rp.candidates(req, catalog, general=True)
    print(f'{label}: exact={len(exact)} general={len(general)}', [ (p['name'], p['allowedSlots']) for p in list(general.values())[:8]])
# Why each Seoul place is out, for the plain request
req = Req()
reasons = collections.Counter()
for k, p in catalog.items():
    if not rp.in_regions(p.get('address',''), ['서울']): reasons['not seoul'] += 1; continue
    if p.get('visibility') != 'PUBLIC': reasons['not public'] += 1; continue
    if not rp.current_review(p.get('openingHours', {})): reasons['hours not currently verified'] += 1; continue
    if rp.cost_amount(p) is None: reasons['cost not currently verified'] += 1; continue
    if not rp.open_slots(p, today): reasons['closed in all 3 slots today'] += 1; continue
    reasons['eligible'] += 1
print('seoul place filter:', dict(reasons))

# --- With the consent the server asks for: does a Seoul day course come out of the PENDING places?
pend = load('_api_v1_tour_recommendation-catalog_pending')
pending = {p['id']: {**p, 'artist': '', 'poi_id': p['id']} for p in (pend or {}).get('data', []) if isinstance(p, dict) and p.get('id')}
from fastapi import HTTPException
for label, artist_ids in (('no artist', []), ('artist id 1', [1])):
    for ack in (False, True):
        req = Req(artistIds=artist_ids); req.acknowledgeUnverifiedConditions = ack
        try:
            allowed, general, unverified = rp.select_scope(req, pending, need=3)
            ranked = sorted(allowed.values(), key=lambda p: p['id'])
            course = rp.find_feasible_course(ranked, req.budget)
            stops = []
            if course:
                for day in course.get('itinerary', []):
                    for slot in ('morning', 'afternoon', 'evening'):
                        for pl in day.get(slot, {}).get('places', []):
                            stops.append((slot, allowed[pl['poiId']]['name']))
            print(f'{label} ack={ack}: scope={len(allowed)} general={general} unverified={unverified} course={stops}')
        except HTTPException as e:
            print(f'{label} ack={ack}: HTTP {e.status_code} {e.detail}')

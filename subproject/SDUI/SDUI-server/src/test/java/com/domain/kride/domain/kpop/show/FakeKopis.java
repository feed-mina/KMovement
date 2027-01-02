package com.domain.kride.domain.kpop.show;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

/** 시험용 KOPIS. 공식 안내서 5.0의 답 모양을 흉내 내고, 이 컴퓨터 안에서만 뜬다. */
public final class FakeKopis implements AutoCloseable {

    /** 주소에 넣을 때 꼭 바꿔 적어야 하는 글자가 든 열쇠. */
    public static final String KEY = "test+key/only==";

    public record Show(String id, String title, String from, String to, String venueId, String cast, String age, String price, String guide, String sellers, String updated) {
        public Show withGuide(String value) {
            return new Show(id, title, from, to, venueId, cast, age, price, value, sellers, updated);
        }

        public Show withPrice(String value) {
            return new Show(id, title, from, to, venueId, cast, age, value, guide, sellers, updated);
        }

        public Show withDates(String first, String last) {
            return new Show(id, title, first, last, venueId, cast, age, price, guide, sellers, updated);
        }

        public Show withTitle(String value) {
            return new Show(id, value, from, to, venueId, cast, age, price, guide, sellers, updated);
        }

        public Show updated(String date) {
            return new Show(id, title, from, to, venueId, cast, age, price, guide, sellers, date);
        }
    }

    public record Venue(String name, String area, String address, String lat, String lng) {
    }

    private final HttpServer server;
    private final Map<String, Show> shows = Collections.synchronizedMap(new LinkedHashMap<>());
    private final Map<String, Venue> venues = Collections.synchronizedMap(new LinkedHashMap<>());
    private final List<String> asked = Collections.synchronizedList(new ArrayList<>());
    /** 주소(열쇠 뺀 것)를 보고 정해 둔 답을 준다. null 이면 평소처럼 답한다. */
    private volatile Function<String, Answer> trouble = path -> null;

    public record Answer(int status, String body, long waitMillis) {
        public static Answer error(String code) {
            return new Answer(200, "<?xml version=\"1.0\" encoding=\"UTF-8\"?><dbs><db><returncode>" + code + "</returncode><errmsg>ERROR</errmsg><responsetime>2027-01-02</responsetime></db></dbs>", 0);
        }

        public static Answer status(int status) {
            return new Answer(status, "<html>blocked</html>", 0);
        }

        public static Answer body(String body) {
            return new Answer(200, body, 0);
        }
    }

    public FakeKopis() {
        try {
            server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
        server.createContext("/openApi/restful", this::answer);
        server.start();
    }

    public String url() {
        return "http://127.0.0.1:" + server.getAddress().getPort() + "/openApi/restful";
    }

    public FakeKopis venue(String id, String name, String area, String address, String lat, String lng) {
        venues.put(id, new Venue(name, area, address, lat, lng));
        return this;
    }

    public FakeKopis show(Show show) {
        shows.put(show.id(), show);
        return this;
    }

    public Show show(String id) {
        return shows.get(id);
    }

    public void remove(String id) {
        shows.remove(id);
    }

    public void clear() {
        shows.clear();
        asked.clear();
        trouble = path -> null;
    }

    public void trouble(Function<String, Answer> rule) {
        trouble = rule;
    }

    /** 지금까지 받은 물음(열쇠는 뺀다). */
    public List<String> asked() {
        return List.copyOf(asked);
    }

    public void forget() {
        asked.clear();
    }

    private static Map<String, String> query(HttpExchange exchange) {
        return java.util.Arrays.stream(exchange.getRequestURI().getRawQuery().split("&")).map(part -> part.split("=", 2))
                .collect(Collectors.toMap(part -> part[0], part -> URLDecoder.decode(part[1], StandardCharsets.UTF_8)));
    }

    private void answer(HttpExchange exchange) throws IOException {
        Map<String, String> query = query(exchange);
        String path = exchange.getRequestURI().getPath().replace("/openApi/restful", "");
        String label = path + query.entrySet().stream().filter(item -> !item.getKey().equals("service")).sorted(Map.Entry.comparingByKey()).map(item -> " " + item.getKey() + "=" + item.getValue()).collect(Collectors.joining());
        asked.add(label);
        Answer answer = trouble.apply(label);
        if (answer == null) answer = KEY.equals(query.get("service")) ? normal(path, query) : Answer.error("02");
        try {
            if (answer.waitMillis() > 0) Thread.sleep(answer.waitMillis());
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
        byte[] body = answer.body().getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().set("Content-Type", "application/xml;charset=UTF-8");
        exchange.sendResponseHeaders(answer.status(), body.length);
        exchange.getResponseBody().write(body);
        exchange.close();
    }

    private Answer normal(String path, Map<String, String> query) {
        if (path.equals("/pblprfr")) return list(query);
        String id = path.substring(path.lastIndexOf('/') + 1);
        if (path.startsWith("/pblprfr/")) return shows.containsKey(id) ? Answer.body(wrap(detail(shows.get(id)))) : Answer.error("04");
        Venue venue = venues.get(id);
        return venue == null ? Answer.error("04") : Answer.body(wrap("<db>" + tag("fcltynm", venue.name()) + tag("mt10id", id) + tag("adres", venue.address()) + tag("la", venue.lat()) + tag("lo", venue.lng()) + "</db>"));
    }

    private static String day(String basic) {
        return basic.substring(0, 4) + "-" + basic.substring(4, 6) + "-" + basic.substring(6);
    }

    private Answer list(Map<String, String> query) {
        String from = day(query.get("stdate")), to = day(query.get("eddate")), since = query.get("afterdate");
        if (java.time.LocalDate.parse(to).toEpochDay() - java.time.LocalDate.parse(from).toEpochDay() > 30) return Answer.error("05");
        int rows = Integer.parseInt(query.get("rows")), page = Integer.parseInt(query.get("cpage"));
        if (rows > 100) return Answer.error("06");
        List<Show> found;
        synchronized (shows) {
            found = shows.values().stream().filter(show -> show.from().compareTo(to) <= 0 && show.to().compareTo(from) >= 0)
                    .filter(show -> since == null || show.updated().compareTo(day(since)) >= 0).skip((long) (page - 1) * rows).limit(rows).toList();
        }
        return Answer.body(wrap(found.stream().map(show -> "<db>" + head(show) + "</db>").collect(Collectors.joining())));
    }

    private String head(Show show) {
        Venue venue = venues.getOrDefault(show.venueId(), new Venue("어느 공연장", "서울특별시", null, null, null));
        return tag("mt20id", show.id()) + tag("prfnm", show.title()) + tag("prfpdfrom", show.from().replace('-', '.')) + tag("prfpdto", show.to().replace('-', '.'))
                + tag("fcltynm", venue.name()) + tag("poster", "http://www.kopis.or.kr/upload/pfmPoster/PF_" + show.id() + ".jpg") + tag("area", venue.area()) + tag("genrenm", "대중음악")
                + tag("openrun", "N") + tag("prfstate", "공연예정");
    }

    private String detail(Show show) {
        String sellers = show.sellers() == null ? "" : java.util.Arrays.stream(show.sellers().split(";")).map(item -> item.split("\\|", 2))
                .map(item -> "<relate>" + tag("relatenm", item[0]) + tag("relateurl", item.length > 1 ? item[1] : null) + "</relate>").collect(Collectors.joining());
        return "<db>" + head(show) + tag("prfcast", show.cast()) + tag("prfcrew", null) + tag("prfruntime", "2시간") + tag("prfage", show.age()) + tag("entrpsnm", null) + tag("entrpsnmP", "주최 회사")
                + tag("pcseguidance", show.price()) + tag("sty", null) + tag("updatedate", show.updated() + " 10:00:00.0") + "<styurls><styurl>http://www.kopis.or.kr/upload/pfmIntroImage/x.jpg</styurl></styurls>"
                + tag("mt10id", show.venueId()) + tag("dtguidance", show.guide()) + "<relates>" + sellers + "</relates></db>";
    }

    private static String wrap(String rows) {
        return "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<dbs>\n" + rows + "\n</dbs>";
    }

    private static String tag(String name, String value) {
        // 빈 값은 KOPIS 처럼 빈칸 하나가 든 칸으로 온다.
        return "<" + name + ">" + (value == null ? " " : value.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")) + "</" + name + ">";
    }

    @Override
    public void close() {
        server.stop(0);
    }
}

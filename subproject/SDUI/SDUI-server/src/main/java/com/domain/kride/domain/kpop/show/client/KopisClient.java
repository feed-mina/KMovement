package com.domain.kride.domain.kpop.show.client;

import com.domain.kride.domain.kpop.show.dto.KopisShow;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.Node;
import org.w3c.dom.NodeList;

import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilderFactory;
import java.io.ByteArrayInputStream;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

/**
 * KOPIS Open API(공연목록, 공연상세, 공연시설상세) 읽기.
 * 열쇠가 주소 안에 들어가는 방식이라 주소를 기록하지 않는 JDK HttpClient 를 쓰고,
 * 오류에는 원래 예외를 붙이지 않는다(원래 예외의 글에 주소가 들어 있을 수 있다).
 */
@Component
public class KopisClient {

    /** 한 쪽에 받을 수 있는 가장 많은 공연 수. */
    public static final int PAGE_SIZE = 100;
    /** 한 번에 물을 수 있는 가장 긴 기간(날). */
    public static final int MAX_DAYS = 31;
    private static final String POPULAR_MUSIC = "CCCD";
    private static final DateTimeFormatter DAY = DateTimeFormatter.BASIC_ISO_DATE;

    /** KOPIS 에서 못 받은 까닭. 글에는 열쇠도 주소도 넣지 않는다. */
    public static class KopisException extends RuntimeException {
        private final boolean fatal;

        public KopisException(String message, boolean fatal) {
            super(message);
            this.fatal = fatal;
        }

        /** 열쇠 문제처럼 다시 물어도 소용없는 오류. */
        public boolean fatal() {
            return fatal;
        }
    }

    /** 목록 한 쪽. last 면 다음 쪽이 없다. */
    public record Page(List<KopisShow> shows, boolean last) {
    }

    private final HttpClient http;
    private final String key;
    private final String baseUrl;
    private final Duration timeout;

    @Autowired
    public KopisClient(@Value("${kopis.service-key:}") String key,
                       @Value("${kopis.base-url:https://www.kopis.or.kr/openApi/restful}") String baseUrl,
                       @Value("${kopis.timeout:20s}") Duration timeout) {
        this.key = key == null ? "" : key.trim();
        this.baseUrl = baseUrl.replaceAll("/+$", "");
        this.timeout = timeout;
        this.http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).followRedirects(HttpClient.Redirect.NORMAL).build();
    }

    /** 열쇠가 서버에 들어 있는지. 값은 내보내지 않는다. */
    public boolean ready() {
        return !key.isEmpty();
    }

    /**
     * 기간 안에 하는 대중음악 공연 한 쪽. 출연자와 시간은 목록에 없어 detail 로 따로 받는다.
     * changedSince 를 주면 그날부터 새로 올라왔거나 바뀐 공연만 온다.
     */
    public Page page(LocalDate from, LocalDate to, LocalDate changedSince, int page) {
        Map<String, String> query = new LinkedHashMap<>();
        query.put("stdate", DAY.format(from));
        query.put("eddate", DAY.format(to));
        query.put("cpage", String.valueOf(page));
        query.put("rows", String.valueOf(PAGE_SIZE));
        query.put("shcate", POPULAR_MUSIC);
        if (changedSince != null) query.put("afterdate", DAY.format(changedSince));
        List<Element> rows = read("/pblprfr", query);
        // 번호나 날짜가 없는 줄은 버린다. 다음 쪽이 있는지는 버리기 전 수로 본다.
        List<KopisShow> shows = rows.stream().map(KopisClient::listed)
                .filter(show -> show.id() != null && show.title() != null && show.from() != null && show.to() != null && show.from().compareTo(show.to()) <= 0).toList();
        return new Page(shows, rows.size() < PAGE_SIZE);
    }

    /** 공연 하나의 자세한 값. 없으면 오류. */
    public KopisShow detail(String id) {
        List<Element> rows = read("/pblprfr/" + safe(id), Map.of());
        if (rows.isEmpty()) throw new KopisException("공연을 찾지 못했습니다", false);
        return detailed(rows.get(0));
    }

    /** 공연장 주소와 좌표. */
    public KopisShow.Place place(String venueId) {
        List<Element> rows = read("/prfplc/" + safe(venueId), Map.of());
        if (rows.isEmpty()) throw new KopisException("공연장을 찾지 못했습니다", false);
        Element row = rows.get(0);
        Double lat = number(text(row, "la")), lng = number(text(row, "lo"));
        boolean inKorea = lat != null && lng != null && lat >= 33 && lat <= 39 && lng >= 124 && lng <= 132;
        return new KopisShow.Place(text(row, "adres"), inKorea ? lat : null, inKorea ? lng : null);
    }

    private static String safe(String id) {
        if (id == null || !id.matches("[A-Za-z0-9]{1,20}")) throw new KopisException("번호가 이상합니다", false);
        return id;
    }

    private static KopisShow listed(Element row) {
        return new KopisShow(text(row, "mt20id"), text(row, "prfnm"), day(text(row, "prfpdfrom")), day(text(row, "prfpdto")),
                text(row, "fcltynm"), text(row, "area"), text(row, "prfstate"),
                null, null, null, null, null, null, null, null, null, null, null, null);
    }

    private static KopisShow detailed(Element row) {
        List<KopisShow.Seller> sellers = new ArrayList<>();
        NodeList links = row.getElementsByTagName("relate");
        for (int i = 0; i < links.getLength(); i++) {
            Element link = (Element) links.item(i);
            String name = text(link, "relatenm"), url = text(link, "relateurl");
            if (name != null || url != null) sellers.add(new KopisShow.Seller(name, url));
        }
        String company = java.util.stream.Stream.of("entrpsnmP", "entrpsnmH", "entrpsnm", "entrpsnmA", "entrpsnmS")
                .map(name -> text(row, name)).filter(java.util.Objects::nonNull).findFirst().orElse(null);
        return new KopisShow(text(row, "mt20id"), text(row, "prfnm"), day(text(row, "prfpdfrom")), day(text(row, "prfpdto")),
                text(row, "fcltynm"), text(row, "area"), text(row, "prfstate"),
                text(row, "mt10id"), text(row, "prfcast"), text(row, "prfage"), text(row, "pcseguidance"), text(row, "dtguidance"),
                text(row, "prfruntime"), company, text(row, "updatedate"), sellers, null, null, null);
    }

    /** KOPIS 를 한 번 부르고 dbs 안의 db 들을 돌려준다. 오류도 200 으로 오므로 안의 번호를 본다. */
    private List<Element> read(String path, Map<String, String> query) {
        if (!ready()) throw new KopisException("KOPIS 열쇠가 없습니다", true);
        StringBuilder url = new StringBuilder(baseUrl).append(path).append("?service=").append(encode(key));
        query.forEach((name, value) -> url.append('&').append(name).append('=').append(encode(value)));
        HttpResponse<byte[]> response;
        CompletableFuture<HttpResponse<byte[]>> answer = null;
        try {
            HttpRequest request = HttpRequest.newBuilder(URI.create(url.toString())).timeout(timeout).header("Accept", "application/xml").GET().build();
            // 요청의 timeout 은 답의 머리까지만 잰다. 본문이 오다가 멈춰도 기다리지 않게 전체 시간도 잰다.
            answer = http.sendAsync(request, HttpResponse.BodyHandlers.ofByteArray());
            response = answer.get(timeout.toMillis() * 2, TimeUnit.MILLISECONDS);
        } catch (TimeoutException e) {
            answer.cancel(true);
            throw new KopisException("KOPIS 가 제때 답하지 않았습니다", false);
        } catch (ExecutionException e) {
            throw new KopisException(e.getCause() instanceof HttpTimeoutException ? "KOPIS 가 제때 답하지 않았습니다" : "KOPIS 에 연결하지 못했습니다", false);
        } catch (IllegalArgumentException e) {
            throw new KopisException("KOPIS 주소가 이상합니다", true);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new KopisException("받다가 멈췄습니다", true);
        }
        if (response.statusCode() != 200) throw new KopisException("KOPIS 가 " + response.statusCode() + " 로 답했습니다", false);
        return rows(response.body());
    }

    static List<Element> rows(byte[] xml) {
        Document document;
        try {
            DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
            factory.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
            factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
            factory.setXIncludeAware(false);
            factory.setExpandEntityReferences(false);
            var builder = factory.newDocumentBuilder();
            builder.setErrorHandler(null);
            document = builder.parse(new ByteArrayInputStream(xml));
        } catch (Exception e) {
            throw new KopisException("KOPIS 답을 읽지 못했습니다", false);
        }
        Element root = document.getDocumentElement();
        List<Element> rows = new ArrayList<>();
        for (Node node = root.getFirstChild(); node != null; node = node.getNextSibling()) {
            if (node instanceof Element element && element.getTagName().equals("db")) rows.add(element);
        }
        NodeList codes = root.getElementsByTagName("returncode");
        String code = codes.getLength() == 0 ? null : codes.item(0).getTextContent().trim();
        if (code != null && !code.equals("00")) {
            if (code.equals("04")) return List.of(); // 자료 없음
            throw new KopisException(reason(code), code.equals("01") || code.equals("02"));
        }
        if (!root.getTagName().equals("dbs")) throw new KopisException("KOPIS 답의 모양이 다릅니다", false);
        return code == null ? rows : List.of();
    }

    private static String reason(String code) {
        return switch (code) {
            case "01" -> "KOPIS 오류 01: 물어본 값이 잘못됐습니다";
            case "02" -> "KOPIS 오류 02: 등록되지 않은 열쇠입니다";
            case "03" -> "KOPIS 오류 03: KOPIS 쪽 자료 오류입니다";
            case "05" -> "KOPIS 오류 05: 기간이 31일을 넘었습니다";
            case "06" -> "KOPIS 오류 06: 한 번에 100건을 넘게 물었습니다";
            default -> "KOPIS 오류 " + code.replaceAll("[^0-9A-Za-z]", "");
        };
    }

    private static String encode(String value) {
        return URLEncoder.encode(value, StandardCharsets.UTF_8);
    }

    /** 바로 아래 칸의 글. 비어 있으면 null. */
    private static String text(Element row, String name) {
        for (Node node = row.getFirstChild(); node != null; node = node.getNextSibling()) {
            if (node instanceof Element element && element.getTagName().equals(name)) {
                String value = element.getTextContent().replaceAll("\\s+", " ").trim();
                return value.isEmpty() ? null : value;
            }
        }
        return null;
    }

    /** "2027.01.15" → "2027-01-15". 날짜가 아니면 null. */
    private static String day(String value) {
        if (value == null) return null;
        String date = value.replace('.', '-');
        try {
            return LocalDate.parse(date).toString();
        } catch (RuntimeException e) {
            return null;
        }
    }

    private static Double number(String value) {
        try {
            return value == null ? null : Double.valueOf(value);
        } catch (NumberFormatException e) {
            return null;
        }
    }
}

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.Reader;
import java.io.Writer;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Deque;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Properties;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

/**
 * KRIDE 마인크래프트 플러그인을 진짜 Paper 서버에서 돌려 보는 시험 환경 (미니PC · Windows 기준, 다른 OS 에서도 돈다).
 * 자바 21 만 있으면 된다. 따로 설치할 것이 없도록 파일 하나로 두었다: java KrideTestServer.java <명령>
 *
 *   setup      준비: Paper 내려받기, 플러그인 만들기, 약관 동의 확인
 *   mock       흉내 KRIDE 서버 + 게임 서버 켜기 (진짜 KRIDE 서버와 열쇠 없이 블록이 서는 것을 본다)
 *   real       진짜 KRIDE 서버에 이어서 게임 서버 켜기
 *   lan on|off 집 안의 다른 PC 에서 들어올 수 있게 열기 / 닫기
 *   mock-only  흉내 KRIDE 서버만 켜기
 *   selftest   흉내 KRIDE 서버가 약속한 답을 하는지 스스로 확인
 *
 * 만들어지는 파일은 모두 이 폴더의 work/ 안에 있고 git 에 올라가지 않는다.
 * 마인크래프트 공식 제품이 아니다.
 */
public class KrideTestServer {
    static final String PAPER_VERSION = "1.21.11";
    static final String USER_AGENT = "kride-minecraft-test-server/0.1 (https://github.com/feed-mina/KMovement)";
    /** 흉내 서버끼리만 쓰는 값이다. 비밀이 아니다. 진짜 KRIDE 서버의 열쇠를 여기에 적지 않는다. */
    static final String MOCK_TOKEN = "local-mock-only-not-a-secret";
    static final String MOCK_CODE = "TEST2345";
    static final int MOCK_PORT = 8765;
    static final int GAME_PORT = 25565;

    static final Path HERE = Path.of("").toAbsolutePath();
    static final Path WORK = HERE.resolve("work");
    static final Path PAPER_JAR = WORK.resolve("paper-" + PAPER_VERSION + ".jar");
    static final Path PLUGIN_JAR = WORK.resolve("kride-minecraft.jar");
    static final Path SETTINGS = WORK.resolve("settings.properties");

    static final BufferedReader IN = new BufferedReader(new InputStreamReader(System.in));

    public static void main(String[] args) throws Exception {
        if (Runtime.version().feature() < 21) {
            say("자바 21 이상이 필요해요. 지금은 " + Runtime.version().feature() + " 이에요.");
            say("https://adoptium.net/temurin/releases/?version=21 에서 21 을 받아 설치한 뒤 다시 해 주세요.");
            System.exit(1);
        }
        String command = args.length == 0 ? "" : args[0].toLowerCase(Locale.ROOT);
        try {
            switch (command) {
                case "setup" -> setup();
                case "mock" -> runMock();
                case "real" -> runReal();
                case "lan" -> lan(args.length > 1 ? args[1] : "");
                case "mock-only" -> mockOnly();
                case "selftest" -> selfTest();
                default -> {
                    say("쓸 수 있는 명령: setup · mock · real · lan on|off · mock-only · selftest");
                    say("처음이라면 1-setup.bat 을 두 번 눌러 실행하세요. 순서는 README.md 에 있어요.");
                }
            }
        } catch (Stop stop) {
            say("");
            say("[멈춤] " + stop.getMessage());
            System.exit(1);
        }
    }

    /** 사람이 고칠 수 있는 이유로 멈출 때 쓴다. 긴 오류 글 대신 한 줄만 보여 준다. */
    static final class Stop extends RuntimeException {
        Stop(String message) { super(message); }
    }

    static void say(String line) { System.out.println(line); }

    static String ask(String question) {
        System.out.print(question + " ");
        System.out.flush();
        try {
            String line = IN.readLine();
            return line == null ? "" : line.strip();
        } catch (IOException e) {
            return "";
        }
    }

    static boolean yes(String question) {
        String answer = ask(question + " (y 입력 후 Enter = 예 / 그냥 Enter = 아니오)").toLowerCase(Locale.ROOT);
        return answer.equals("y") || answer.equals("yes");
    }

    // ───────────────────────── 준비 ─────────────────────────

    static void setup() throws Exception {
        say("== KRIDE 게임 서버 시험 환경 준비 ==");
        say("자바 " + Runtime.version().feature() + " 확인됨. 이 PC 의 메모리 " + totalMemoryMb() / 1024 + "GB → 게임 서버에 " + serverMemoryMb() + "MB 를 줍니다.");
        Files.createDirectories(WORK);

        say("");
        say("[1/3] 게임 서버 프로그램(Paper " + PAPER_VERSION + ")");
        fetchPaper();

        say("");
        say("[2/3] KRIDE 플러그인 파일");
        buildPlugin();

        say("");
        say("[3/3] 마인크래프트 이용 약관");
        Properties settings = loadSettings();
        if ("true".equals(settings.getProperty("eula"))) {
            say("이미 동의했다고 적혀 있어요. (work/settings.properties)");
        } else {
            say("게임 서버를 켜려면 마인크래프트 이용 약관(EULA)에 본인이 동의해야 해요.");
            say("약관: https://aka.ms/MinecraftEULA");
            if (yes("약관을 읽었고 동의하나요?")) {
                settings.setProperty("eula", "true");
                saveSettings(settings);
                say("동의를 적어 두었어요.");
            } else {
                say("동의하지 않으면 서버가 켜지지 않아요. 나중에 1-setup.bat 을 다시 실행해 동의할 수 있어요.");
            }
        }
        say("");
        say("준비가 끝났어요. 다음은 2-start-mock.bat 입니다 (진짜 KRIDE 서버 없이 먼저 블록을 세워 봅니다).");
    }

    /** Paper 의 공식 내려받기 창구(fill.papermc.io)에서 받고, 받은 파일이 온전한지 지문(SHA-256)으로 확인한다. */
    static void fetchPaper() throws Exception {
        if (Files.isRegularFile(PAPER_JAR) && Files.size(PAPER_JAR) > 1_000_000) {
            say("이미 받아 두었어요: " + HERE.relativize(PAPER_JAR));
            return;
        }
        Path dropped = firstJar(HERE, "paper");
        if (dropped != null) {
            Files.copy(dropped, PAPER_JAR, StandardCopyOption.REPLACE_EXISTING);
            say("이 폴더에 넣어 둔 " + dropped.getFileName() + " 을 씁니다.");
            return;
        }
        String api = env("KRIDE_TEST_PAPER_API", "https://fill.papermc.io/v3");
        HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(15)).followRedirects(HttpClient.Redirect.NORMAL).build();
        try {
            HttpRequest list = HttpRequest.newBuilder(URI.create(api + "/projects/paper/versions/" + PAPER_VERSION + "/builds"))
                    .timeout(Duration.ofSeconds(30)).header("User-Agent", USER_AGENT).header("Accept", "application/json").GET().build();
            HttpResponse<String> answer = http.send(list, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (answer.statusCode() != 200) throw new IOException("목록 답이 " + answer.statusCode());
            Map<String, Object> build = pickBuild(Json.parse(answer.body()));
            if (build == null) throw new IOException("받을 수 있는 판이 목록에 없음");
            Map<String, Object> file = Json.map(Json.map(build.get("downloads")).get("server:default"));
            String url = Json.text(file.get("url"));
            String sha = Json.text(Json.map(file.get("checksums")).get("sha256"));
            if (url == null) throw new IOException("내려받기 주소가 답에 없음");
            say("내려받는 중… (약 50MB, 판 번호 " + Json.text(build.get("id")) + ")");
            Path part = WORK.resolve("paper.part");
            HttpRequest get = HttpRequest.newBuilder(URI.create(url)).timeout(Duration.ofMinutes(10)).header("User-Agent", USER_AGENT).GET().build();
            HttpResponse<Path> got = http.send(get, HttpResponse.BodyHandlers.ofFile(part));
            if (got.statusCode() != 200) throw new IOException("파일 답이 " + got.statusCode());
            if (sha != null) {
                String actual = sha256(part);
                if (!sha.equalsIgnoreCase(actual)) {
                    Files.deleteIfExists(part);
                    throw new IOException("받은 파일의 지문이 안내된 값과 다름(파일이 깨졌거나 바뀜)");
                }
                say("파일 지문 확인됨.");
            } else {
                say("주의: 내려받기 창구가 지문을 알려 주지 않아 파일 확인을 건너뛰었어요.");
            }
            Files.move(part, PAPER_JAR, StandardCopyOption.REPLACE_EXISTING);
            say("받았어요: " + HERE.relativize(PAPER_JAR));
        } catch (IOException | RuntimeException failed) {
            throw new Stop("Paper 를 내려받지 못했어요 (" + failed.getMessage() + ").\n"
                    + "  직접 받는 방법: https://papermc.io/downloads/paper 에서 " + PAPER_VERSION + " 판을 받아\n"
                    + "  이 폴더(" + HERE + ")에 넣고 1-setup.bat 을 다시 실행하세요. 파일 이름이 paper 로 시작하면 됩니다.");
        }
    }

    /** 안정판(STABLE) 가운데 가장 새것. 없으면 목록의 첫째. */
    static Map<String, Object> pickBuild(Object root) {
        List<Object> builds = root instanceof List<?> list ? new ArrayList<>(list) : Json.list(Json.map(root).get("builds"));
        Map<String, Object> best = null;
        long bestId = -1;
        for (Object item : builds) {
            Map<String, Object> build = Json.map(item);
            if (!"STABLE".equals(Json.text(build.get("channel")))) continue;
            long id = build.get("id") instanceof Number n ? n.longValue() : 0;
            if (id > bestId) { best = build; bestId = id; }
        }
        if (best == null && !builds.isEmpty()) best = Json.map(builds.get(0));
        return best == null || best.isEmpty() ? null : best;
    }

    /** 이 저장소의 플러그인 코드로 jar 를 새로 만든다. 못 만들면 넣어 둔 파일을 쓴다. */
    static void buildPlugin() throws Exception {
        Path project = HERE.getParent();
        boolean windows = System.getProperty("os.name", "").toLowerCase(Locale.ROOT).contains("win");
        Path wrapper = project == null ? null : project.resolve(windows ? "gradlew.bat" : "gradlew");
        boolean skip = "1".equals(env("KRIDE_TEST_SKIP_BUILD", ""));
        if (!skip && wrapper != null && Files.isRegularFile(wrapper)) {
            say("플러그인을 지금 코드로 새로 만드는 중… (처음에는 몇 분 걸려요)");
            List<String> command = windows ? List.of("cmd", "/c", "gradlew.bat", "jar", "--console=plain", "-q")
                    : List.of("sh", "./gradlew", "jar", "--console=plain", "-q");
            int code;
            try {
                code = new ProcessBuilder(command).directory(project.toFile()).inheritIO().start().waitFor();
            } catch (IOException cannotStart) {
                code = -1;
            }
            Path built = code == 0 ? firstJar(project.resolve("build").resolve("libs"), "kride-minecraft") : null;
            if (built != null) {
                Files.copy(built, PLUGIN_JAR, StandardCopyOption.REPLACE_EXISTING);
                say("만들었어요: " + built.getFileName());
                return;
            }
            say("새로 만들지 못했어요. 넣어 둔 파일이 있는지 찾아볼게요.");
        }
        Path dropped = firstJar(HERE, "kride-minecraft");
        if (dropped != null) {
            Files.copy(dropped, PLUGIN_JAR, StandardCopyOption.REPLACE_EXISTING);
            say("이 폴더에 넣어 둔 " + dropped.getFileName() + " 을 씁니다.");
            return;
        }
        if (Files.isRegularFile(PLUGIN_JAR)) {
            say("전에 준비한 플러그인 파일을 그대로 씁니다.");
            return;
        }
        throw new Stop("플러그인 파일이 없어요.\n"
                + "  GitHub 의 KMovement → Actions → 맨 위 초록 체크 줄 → 아래 Artifacts 의 kride-minecraft-plugin 을 받아 압축을 풀고,\n"
                + "  나온 .jar 파일을 이 폴더(" + HERE + ")에 넣은 뒤 1-setup.bat 을 다시 실행하세요.");
    }

    static Path firstJar(Path dir, String prefix) throws IOException {
        if (dir == null || !Files.isDirectory(dir)) return null;
        try (Stream<Path> files = Files.list(dir)) {
            return files.filter(p -> {
                String name = p.getFileName().toString().toLowerCase(Locale.ROOT);
                return name.startsWith(prefix) && name.endsWith(".jar") && Files.isRegularFile(p);
            }).max((a, b) -> Long.compare(a.toFile().lastModified(), b.toFile().lastModified())).orElse(null);
        }
    }

    // ───────────────────────── 게임 서버 켜기 ─────────────────────────

    static void runMock() throws Exception {
        requireReady();
        Path dir = WORK.resolve("mock");
        MockKride mock = new MockKride(WORK.resolve("mock-kride"), MOCK_PORT, catalogFile());
        try {
            mock.start();
        } catch (IOException busy) {
            throw new Stop("흉내 KRIDE 서버가 쓸 " + MOCK_PORT + "번 문이 이미 쓰이고 있어요. 먼저 켜 둔 검은 창이 있으면 닫아 주세요.");
        }
        String base = "http://127.0.0.1:" + MOCK_PORT;
        prepare(dir, base, base + "/api/kride/minecraft/catalog", MOCK_TOKEN);
        say("== 흉내 KRIDE 서버로 시험 ==");
        say("조종 화면: " + base + "  (브라우저에서 열면 버튼으로 블록을 더하고 빼 볼 수 있어요)");
        say("게임에 들어가서 채팅 창에 입력할 것:  /kride " + MOCK_CODE);
        try {
            startPaper(dir, Map.of());
        } finally {
            mock.stop();
        }
    }

    static void runReal() throws Exception {
        requireReady();
        Properties settings = loadSettings();
        String web = settings.getProperty("real.web-url", "");
        String api = settings.getProperty("real.api-url", "");
        if (web.isEmpty() || yes("저장된 KRIDE 주소는 " + web + " 입니다. 바꿀까요?")) {
            web = trimSlash(ask("KRIDE 웹 주소를 입력하세요 (예: https://www.example.com):"));
            if (!webAddress(web)) throw new Stop("주소는 http:// 또는 https:// 로 시작해야 해요.");
            String apiTyped = trimSlash(ask("KRIDE 서버(Spring) 주소가 웹과 다르면 입력하세요. 같으면 그냥 Enter:"));
            api = apiTyped.isEmpty() ? web : apiTyped;
            if (!webAddress(api)) throw new Stop("주소는 http:// 또는 https:// 로 시작해야 해요.");
            settings.setProperty("real.web-url", web);
            settings.setProperty("real.api-url", api);
            saveSettings(settings);
        }
        if (api.isEmpty()) api = web;
        String token = realToken();
        String catalog = web + "/api/kride/minecraft/catalog";

        say("");
        say("== 켜기 전에 KRIDE 서버에 먼저 물어봅니다 ==");
        boolean ok = preflight(api, catalog, token);
        if (!ok && !yes("위 문제가 있어도 게임 서버를 켤까요?")) throw new Stop("문제를 고친 뒤 다시 실행해 주세요.");

        Path dir = WORK.resolve("real");
        // 열쇠는 설정 파일에 적지 않고 게임 서버에만 건네준다(환경 변수).
        prepare(dir, api, catalog, "");
        say("== 진짜 KRIDE 서버로 시험 ==");
        say("KRIDE 웹의 도감 화면에서 연결 코드를 받아, 게임 채팅 창에 /kride <코드> 를 입력하세요.");
        startPaper(dir, Map.of("KRIDE_MINECRAFT_SERVER_TOKEN", token));
    }

    /** 열쇠를 찾는 순서: 이미 있는 환경 변수 → work/key.txt → 직접 입력. 화면과 기록에는 보여 주지 않는다. */
    static String realToken() throws IOException {
        String fromEnv = env("KRIDE_MINECRAFT_SERVER_TOKEN", "").strip();
        if (!fromEnv.isEmpty()) {
            say("열쇠: 이 PC 의 환경 변수에서 읽었어요.");
            return fromEnv;
        }
        Path keyFile = WORK.resolve("key.txt");
        if (Files.isRegularFile(keyFile)) {
            String saved = Files.readString(keyFile, StandardCharsets.UTF_8).strip();
            if (!saved.isEmpty()) {
                say("열쇠: work/key.txt 에서 읽었어요.");
                return saved;
            }
        }
        say("KRIDE 서버의 KRIDE_MINECRAFT_SERVER_TOKEN 과 같은 열쇠가 필요해요.");
        String typed;
        if (System.console() != null) {
            char[] hidden = System.console().readPassword("열쇠를 붙여 넣고 Enter (글자는 화면에 보이지 않아요): ");
            typed = hidden == null ? "" : new String(hidden).strip();
        } else {
            typed = ask("열쇠를 붙여 넣고 Enter:");
        }
        if (typed.isEmpty()) throw new Stop("열쇠가 비어 있어요.");
        if (yes("다음에 다시 묻지 않도록 이 PC 의 work/key.txt 에 저장할까요? (git 에는 올라가지 않아요)")) {
            Files.createDirectories(WORK);
            Files.writeString(keyFile, typed + System.lineSeparator(), StandardCharsets.UTF_8);
        }
        return typed;
    }

    /** 진짜 KRIDE 서버가 답하는지, 열쇠가 맞는지 게임 서버를 켜기 전에 확인한다. */
    static boolean preflight(String api, String catalogUrl, String token) {
        HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).followRedirects(HttpClient.Redirect.NORMAL).build();
        boolean ok = true;
        try {
            HttpResponse<String> answer = http.send(HttpRequest.newBuilder(URI.create(catalogUrl)).timeout(Duration.ofSeconds(15))
                    .header("Accept", "application/json").GET().build(), HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            int shapes = answer.statusCode() == 200 ? Json.map(Json.map(Json.parseOrNull(answer.body())).get("shapes")).size() : -1;
            if (shapes > 0) say("  [통과] 블록 모양 자료: 모양 " + shapes + "개를 받았어요.");
            else { ok = false; say("  [문제] 블록 모양 자료를 읽지 못했어요 (답 " + answer.statusCode() + "). 웹 주소가 맞는지, 최신 코드가 배포됐는지 보세요."); }
        } catch (Exception failed) {
            ok = false;
            say("  [문제] 블록 모양 자료 주소에 닿지 않아요: " + failed.getClass().getSimpleName());
        }
        try {
            // 아무도 쓰지 않는 번호로 물어본다. 열쇠가 맞으면 "그런 사람 없음(404)"이 돌아온다.
            HttpResponse<Void> answer = http.send(HttpRequest.newBuilder(URI.create(api + "/api/v1/game/minecraft/players/00000000-0000-0000-0000-000000000000/blocks"))
                    .timeout(Duration.ofSeconds(15)).header("X-Kride-Game-Token", token).header("Accept", "application/json").GET().build(),
                    HttpResponse.BodyHandlers.discarding());
            switch (answer.statusCode()) {
                case 404, 200 -> say("  [통과] 열쇠: KRIDE 서버가 이 열쇠를 받아들였어요.");
                case 401, 403 -> { ok = false; say("  [문제] 열쇠: KRIDE 서버가 거절했어요. 양쪽 열쇠가 같은지 보세요."); }
                case 503 -> { ok = false; say("  [문제] 열쇠: KRIDE 서버에 열쇠가 아직 안 들어가 기능이 닫혀 있어요 (가이드 5번 칸)."); }
                default -> { ok = false; say("  [문제] 열쇠 확인의 답이 " + answer.statusCode() + " 이에요. 서버(Spring) 주소가 다를 수 있어요."); }
            }
        } catch (Exception failed) {
            ok = false;
            say("  [문제] KRIDE 서버 주소에 닿지 않아요: " + failed.getClass().getSimpleName());
        }
        return ok;
    }

    static void requireReady() throws IOException {
        if (!Files.isRegularFile(PAPER_JAR) || !Files.isRegularFile(PLUGIN_JAR)) throw new Stop("준비가 아직 안 됐어요. 1-setup.bat 을 먼저 실행하세요.");
        if (!"true".equals(loadSettings().getProperty("eula"))) throw new Stop("약관 동의가 적혀 있지 않아요. 1-setup.bat 을 다시 실행해 동의해 주세요.");
    }

    /** 게임 서버 폴더를 채운다. 이미 있는 파일은 우리가 맡은 줄만 고치고 나머지는 그대로 둔다. */
    static void prepare(Path dir, String apiUrl, String catalogUrl, String token) throws IOException {
        boolean lan = "true".equals(loadSettings().getProperty("lan"));
        Path plugins = dir.resolve("plugins");
        Files.createDirectories(plugins.resolve("Kride"));
        Files.writeString(dir.resolve("eula.txt"), "# agreed by the owner in 1-setup (https://aka.ms/MinecraftEULA)\neula=true\n", StandardCharsets.UTF_8);

        Path properties = dir.resolve("server.properties");
        if (!Files.exists(properties)) {
            Files.writeString(properties, String.join("\n",
                    "# KRIDE test server (light settings for a mini PC)",
                    "motd=KRIDE test server (unofficial)",
                    "server-port=" + GAME_PORT,
                    "max-players=5",
                    "view-distance=6",
                    "simulation-distance=4",
                    "level-type=minecraft\\:flat",
                    "generate-structures=false",
                    "allow-nether=false",
                    "difficulty=peaceful",
                    "gamemode=creative",
                    "spawn-protection=0",
                    "") , StandardCharsets.UTF_8);
        }
        Map<String, String> managed = new LinkedHashMap<>();
        managed.put("online-mode", "true");                 // 끄면 남의 이름으로 들어올 수 있다
        managed.put("server-ip", lan ? "" : "127.0.0.1");   // 기본은 이 PC 안에서만
        managed.put("white-list", lan ? "true" : "false");  // 집 안에 열 때는 허락한 이름만
        managed.put("enforce-whitelist", lan ? "true" : "false");
        setProperties(properties, managed);

        Path bukkit = dir.resolve("bukkit.yml");
        if (!Files.exists(bukkit)) Files.writeString(bukkit, "settings:\n  allow-end: false\n", StandardCharsets.UTF_8);

        // 예전 플러그인 파일이 남아 있으면 같은 /kride 명령끼리 부딪힌다.
        try (Stream<Path> files = Files.list(plugins)) {
            for (Path old : files.filter(p -> p.getFileName().toString().toLowerCase(Locale.ROOT).matches("kride.*\\.jar")).toList()) Files.delete(old);
        }
        Files.copy(PLUGIN_JAR, plugins.resolve("kride-minecraft.jar"), StandardCopyOption.REPLACE_EXISTING);

        Path config = plugins.resolve("Kride").resolve("config.yml");
        if (!Files.exists(config)) {
            Path template = HERE.resolveSibling("src").resolve("main").resolve("resources").resolve("config.yml");
            if (Files.isRegularFile(template)) Files.copy(template, config);
            else Files.writeString(config, "kride:\n  api-url: \"\"\n  catalog-url: \"\"\n  token: \"\"\n", StandardCharsets.UTF_8);
        }
        String text = Files.readString(config, StandardCharsets.UTF_8);
        text = setYaml(text, "api-url", apiUrl);
        text = setYaml(text, "catalog-url", catalogUrl);
        text = setYaml(text, "token", token);
        Files.writeString(config, text, StandardCharsets.UTF_8);
    }

    static void startPaper(Path dir, Map<String, String> extraEnv) throws Exception {
        boolean lan = "true".equals(loadSettings().getProperty("lan"));
        try (ServerSocket probe = new ServerSocket()) {
            probe.bind(new InetSocketAddress(lan ? null : InetAddress.getLoopbackAddress(), GAME_PORT));
        } catch (IOException busy) {
            throw new Stop("게임 서버가 쓸 " + GAME_PORT + "번 문이 이미 쓰이고 있어요. 먼저 켜 둔 게임 서버 창에 stop 을 입력해 끄고 다시 해 주세요.");
        }
        say("");
        if (lan) {
            say("집 안 열기: 켜짐. 다른 PC 의 게임에서 넣을 주소 → " + String.join(" 또는 ", lanAddresses()));
            say("  허락한 이름만 들어올 수 있어요. 서버가 켜진 뒤 이 창에 입력: whitelist add <마인크래프트 이름>");
            say("  Windows 가 방화벽 허용을 물으면 '개인 네트워크'만 체크하세요.");
        } else {
            say("게임에서 넣을 서버 주소: localhost   (이 PC 에서만 들어올 수 있어요)");
        }
        say("게임 판은 서버와 같은 " + PAPER_VERSION + " 로 켜세요. 블록을 부수는 시험을 하려면 이 창에 op <이름> 을 입력합니다.");
        say("끌 때는 이 창에 stop 을 입력하세요. (창의 X 를 누르면 저장이 덜 될 수 있어요)");
        say("아래부터는 게임 서버가 하는 말입니다. Done 으로 시작하는 줄이 나오면 켜진 것입니다.");
        say("────────────────────────────────────────");
        String java = Path.of(System.getProperty("java.home"), "bin", "java").toString();
        List<String> command = List.of(java, "-Xms512M", "-Xmx" + serverMemoryMb() + "M", "-XX:+UseG1GC",
                "-jar", PAPER_JAR.toString(), "--nogui");
        ProcessBuilder builder = new ProcessBuilder(command).directory(dir.toFile()).inheritIO();
        builder.environment().putAll(extraEnv);
        // 흉내 시험 때 이 PC 에 진짜 열쇠가 환경 변수로 있어도 넘어가지 않게 한다.
        if (extraEnv.isEmpty()) builder.environment().remove("KRIDE_MINECRAFT_SERVER_TOKEN");
        int code = builder.start().waitFor();
        say("────────────────────────────────────────");
        say(code == 0 ? "게임 서버가 꺼졌어요." : "게임 서버가 꺼졌어요 (끝난 번호 " + code + "). 위쪽의 빨간 줄을 확인하세요.");
    }

    static void lan(String value) throws IOException {
        Properties settings = loadSettings();
        if (value.equalsIgnoreCase("on")) {
            settings.setProperty("lan", "true");
            saveSettings(settings);
            say("집 안 열기: 켰어요. 다음에 게임 서버를 켤 때부터 같은 공유기에 연결된 PC 에서 들어올 수 있어요.");
            say("허락한 이름만 들어옵니다 (서버 창에서 whitelist add <이름>). 인터넷 바깥으로는 열리지 않아요(공유기 설정을 바꾸지 않는 한).");
        } else if (value.equalsIgnoreCase("off")) {
            settings.setProperty("lan", "false");
            saveSettings(settings);
            say("집 안 열기: 껐어요. 다음부터 이 PC 에서만 들어올 수 있어요.");
        } else {
            say("지금: " + ("true".equals(settings.getProperty("lan")) ? "켜짐" : "꺼짐") + ".  바꾸려면 lan on 또는 lan off");
        }
    }

    static void mockOnly() throws Exception {
        MockKride mock = new MockKride(WORK.resolve("mock-kride"), MOCK_PORT, catalogFile());
        mock.start();
        say("흉내 KRIDE 서버만 켰어요: http://127.0.0.1:" + MOCK_PORT + "  (끄려면 Ctrl+C)");
        Thread.currentThread().join();
    }

    /** 웹이 내주는 것과 같은 블록 모양 자료. 웹 시험이 만들어 플러그인 시험 폴더에 둔 파일을 그대로 쓴다. */
    static Path catalogFile() {
        Path fromRepo = HERE.resolveSibling("src").resolve("test").resolve("resources").resolve("catalog.json");
        if (Files.isRegularFile(fromRepo)) return fromRepo;
        Path local = HERE.resolve("catalog.json");
        if (Files.isRegularFile(local)) return local;
        throw new Stop("블록 모양 자료(catalog.json)를 찾지 못했어요. 이 폴더를 저장소 밖으로 옮겼다면 "
                + "subproject/minecraft-plugin/src/test/resources/catalog.json 을 이 폴더에 복사해 주세요.");
    }

    // ───────────────────────── 작은 도구 ─────────────────────────

    static String env(String name, String fallback) {
        String value = System.getenv(name);
        return value == null || value.isBlank() ? fallback : value;
    }

    static long totalMemoryMb() {
        try {
            var os = (com.sun.management.OperatingSystemMXBean) java.lang.management.ManagementFactory.getOperatingSystemMXBean();
            return os.getTotalMemorySize() / (1024 * 1024);
        } catch (Throwable unknown) {
            return 8192;
        }
    }

    /** 미니PC 에서 다른 프로그램이 쓸 몫을 남긴다. */
    static int serverMemoryMb() {
        long total = totalMemoryMb();
        if (total < 6_000) return 1536;
        if (total < 12_000) return 2048;
        return 3072;
    }

    static List<String> lanAddresses() {
        List<String> found = new ArrayList<>();
        try {
            for (NetworkInterface nic : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!nic.isUp() || nic.isLoopback() || nic.isVirtual()) continue;
                for (InetAddress address : Collections.list(nic.getInetAddresses())) {
                    if (address.isSiteLocalAddress() && address.getAddress().length == 4) found.add(address.getHostAddress());
                }
            }
        } catch (IOException ignored) {
            // 아래에서 안내 글로 대신한다.
        }
        return found.isEmpty() ? List.of("(이 PC 의 집 안 주소 — 설정 > 네트워크에서 IPv4 주소 확인)") : found;
    }

    static Properties loadSettings() throws IOException {
        Properties settings = new Properties();
        if (Files.isRegularFile(SETTINGS)) {
            try (Reader reader = Files.newBufferedReader(SETTINGS, StandardCharsets.UTF_8)) { settings.load(reader); }
        }
        return settings;
    }

    static void saveSettings(Properties settings) throws IOException {
        Files.createDirectories(WORK);
        try (Writer writer = Files.newBufferedWriter(SETTINGS, StandardCharsets.UTF_8)) {
            settings.store(writer, "KRIDE test server settings (this PC only)");
        }
    }

    /** server.properties 에서 맡은 줄만 바꾼다. 없는 줄은 끝에 붙인다. */
    static void setProperties(Path file, Map<String, String> values) throws IOException {
        List<String> lines = new ArrayList<>(Files.readAllLines(file, StandardCharsets.UTF_8));
        Map<String, String> left = new LinkedHashMap<>(values);
        for (int i = 0; i < lines.size(); i++) {
            String line = lines.get(i);
            int eq = line.indexOf('=');
            if (eq <= 0 || line.startsWith("#")) continue;
            String key = line.substring(0, eq).strip();
            if (left.containsKey(key)) lines.set(i, key + "=" + left.remove(key));
        }
        left.forEach((key, value) -> lines.add(key + "=" + value));
        Files.writeString(file, String.join("\n", lines) + "\n", StandardCharsets.UTF_8);
    }

    /** config.yml 의 "키: 값" 한 줄을 바꾼다. 들여쓰기와 다른 줄은 그대로 둔다. */
    static String setYaml(String text, String key, String value) {
        String quoted = "\"" + value.replace("\\", "\\\\").replace("\"", "\\\"") + "\"";
        Pattern line = Pattern.compile("(?m)^(\\s*)" + Pattern.quote(key) + ":.*$");
        Matcher m = line.matcher(text);
        if (m.find()) return m.replaceFirst(Matcher.quoteReplacement(m.group(1) + key + ": " + quoted));
        Matcher section = Pattern.compile("(?m)^kride:\\s*$").matcher(text);
        if (section.find()) return text.substring(0, section.end()) + "\n  " + key + ": " + quoted + text.substring(section.end());
        return text + (text.endsWith("\n") ? "" : "\n") + "kride:\n  " + key + ": " + quoted + "\n";
    }

    static String trimSlash(String url) {
        String u = url == null ? "" : url.strip();
        while (u.endsWith("/")) u = u.substring(0, u.length() - 1);
        return u;
    }

    static boolean webAddress(String url) {
        try {
            URI uri = URI.create(url);
            return ("https".equals(uri.getScheme()) || "http".equals(uri.getScheme())) && uri.getHost() != null;
        } catch (IllegalArgumentException bad) {
            return false;
        }
    }

    static String sha256(Path file) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        try (InputStream in = Files.newInputStream(file)) {
            byte[] buffer = new byte[1 << 16];
            for (int n; (n = in.read(buffer)) > 0; ) digest.update(buffer, 0, n);
        }
        StringBuilder hex = new StringBuilder();
        for (byte b : digest.digest()) hex.append(String.format("%02x", b));
        return hex.toString();
    }

    // ───────────────────────── 스스로 확인 ─────────────────────────

    /** 흉내 KRIDE 서버가 진짜 서버와 같은 주소 · 같은 답 번호로 답하는지 본다. 게임 서버는 켜지 않는다. */
    static void selfTest() throws Exception {
        Path temp = Files.createTempDirectory("kride-selftest");
        MockKride mock = new MockKride(temp, 0, catalogFile());
        mock.start();
        String base = "http://127.0.0.1:" + mock.port();
        HttpClient http = HttpClient.newHttpClient();
        String player = "11111111-2222-3333-4444-555555555555";
        String blocks = base + "/api/v1/game/minecraft/players/" + player + "/blocks";
        List<String> failed = new ArrayList<>();
        try {
            HttpResponse<String> catalog = http.send(HttpRequest.newBuilder(URI.create(base + "/api/kride/minecraft/catalog")).build(), HttpResponse.BodyHandlers.ofString());
            int shapes = Json.map(Json.map(Json.parse(catalog.body())).get("shapes")).size();
            check(failed, "모양 자료를 내준다", catalog.statusCode() == 200 && shapes > 0);

            check(failed, "열쇠가 틀리면 401", get(http, blocks, "wrong").statusCode() == 401);
            check(failed, "잇기 전에는 404", get(http, blocks, MOCK_TOKEN).statusCode() == 404);
            check(failed, "틀린 코드는 404", post(http, base, "AAAA2222", player, MOCK_TOKEN).statusCode() == 404);
            check(failed, "열쇠가 틀린 잇기는 401", post(http, base, MOCK_CODE, player, "wrong").statusCode() == 401);
            check(failed, "맞는 코드는 200", post(http, base, MOCK_CODE, player, MOCK_TOKEN).statusCode() == 200);

            Map<String, Object> data = Json.map(Json.map(Json.parse(get(http, blocks, MOCK_TOKEN).body())).get("data"));
            int souvenirs = Json.list(data.get("souvenirs")).size();
            int photos = Json.list(data.get("photoBlocks")).size();
            check(failed, "이은 뒤 블록 목록을 준다", souvenirs == Math.min(MockKride.START_SOUVENIRS, shapes) && photos == MockKride.PHOTOS.size());
            boolean known = true;
            for (Object s : Json.list(data.get("souvenirs"))) {
                known &= Json.map(Json.map(Json.parse(catalog.body())).get("shapes")).containsKey(Json.text(Json.map(s).get("blockId")));
            }
            check(failed, "받은 블록의 번호가 모두 모양 자료에 있다", known);
            for (Object p : Json.list(data.get("photoBlocks"))) check(failed, "사진 블록 모양이 한도 안이다", MockKride.validShape(Json.map(p)));

            control(http, base, "photo-remove");
            control(http, base, "souvenir-add");
            data = Json.map(Json.map(Json.parse(get(http, blocks, MOCK_TOKEN).body())).get("data"));
            check(failed, "버튼으로 사진 블록이 하나 줄고 받은 블록이 하나 는다",
                    Json.list(data.get("photoBlocks")).size() == photos - 1 && Json.list(data.get("souvenirs")).size() == Math.min(souvenirs + 1, shapes));
            control(http, base, "unlink");
            check(failed, "연결을 끊으면 다시 404", get(http, blocks, MOCK_TOKEN).statusCode() == 404);
            check(failed, "조종 화면이 열린다", http.send(HttpRequest.newBuilder(URI.create(base + "/")).build(), HttpResponse.BodyHandlers.ofString()).statusCode() == 200);
            check(failed, "조종 버튼은 다른 사이트에서 누를 수 없다", http.send(HttpRequest.newBuilder(URI.create(base + "/control/reset"))
                    .header("Origin", "https://example.com").POST(HttpRequest.BodyPublishers.noBody()).build(), HttpResponse.BodyHandlers.discarding()).statusCode() == 403);

            String yaml = setYaml("kride:\n  api-url: \"\"\n  token: \"old\"\nworld:\n  name: kride_blocks\n", "api-url", "http://a\"b");
            yaml = setYaml(yaml, "catalog-url", "http://c");
            check(failed, "설정 파일의 맡은 줄만 바꾼다", yaml.contains("  api-url: \"http://a\\\"b\"") && yaml.contains("  catalog-url: \"http://c\"")
                    && yaml.contains("  token: \"old\"") && yaml.contains("  name: kride_blocks"));
            check(failed, "안정판 가운데 가장 새 판을 고른다", "7".equals(Json.text(pickBuild(Json.parse(
                    "[{\"id\":9,\"channel\":\"BETA\"},{\"id\":7,\"channel\":\"STABLE\"},{\"id\":5,\"channel\":\"STABLE\"}]")).get("id"))));
        } finally {
            mock.stop();
        }
        if (failed.isEmpty()) {
            say("스스로 확인: 모두 통과");
        } else {
            say("스스로 확인: 실패 " + failed.size() + "개 → " + failed);
            System.exit(1);
        }
    }

    static void check(List<String> failed, String what, boolean ok) {
        say((ok ? "  [통과] " : "  [실패] ") + what);
        if (!ok) failed.add(what);
    }

    static HttpResponse<String> get(HttpClient http, String url, String token) throws Exception {
        return http.send(HttpRequest.newBuilder(URI.create(url)).header("X-Kride-Game-Token", token).build(), HttpResponse.BodyHandlers.ofString());
    }

    static HttpResponse<String> post(HttpClient http, String base, String code, String player, String token) throws Exception {
        String body = "{\"code\":\"" + code + "\",\"playerUuid\":\"" + player + "\",\"playerName\":\"Tester\"}";
        return http.send(HttpRequest.newBuilder(URI.create(base + "/api/v1/game/minecraft/link")).header("X-Kride-Game-Token", token)
                .header("Content-Type", "application/json").POST(HttpRequest.BodyPublishers.ofString(body)).build(), HttpResponse.BodyHandlers.ofString());
    }

    static void control(HttpClient http, String base, String action) throws Exception {
        http.send(HttpRequest.newBuilder(URI.create(base + "/control/" + action)).POST(HttpRequest.BodyPublishers.noBody()).build(), HttpResponse.BodyHandlers.discarding());
    }

    // ───────────────────────── 흉내 KRIDE 서버 ─────────────────────────

    /**
     * 진짜 KRIDE 서버(MinecraftLinkController)와 웹의 모양 자료 주소를 흉내 낸다. 이 PC 안에서만 닿는다(127.0.0.1).
     * 같은 주소 · 같은 답 번호 · 같은 답 모양을 쓴다. 다른 점: 코드가 TEST2345 하나로 정해져 있고 몇 번이든 쓸 수 있다.
     */
    static final class MockKride {
        static final int START_SOUVENIRS = 6;
        /** 사진 블록 세 개: 색 확인용 띠, 앞뒤 · 좌우 확인용 F, 지워 보기용 작은 탑. */
        static final List<String> PHOTOS = List.of(colorStrip(), letterF(), smallTower());

        private final Path dir;
        private final int wantedPort;
        private final Path catalogFile;
        private final Deque<String> events = new ArrayDeque<>();
        private final Properties state = new Properties();
        private HttpServer server;

        MockKride(Path dir, int port, Path catalogFile) {
            this.dir = dir;
            this.wantedPort = port;
            this.catalogFile = catalogFile;
        }

        int port() { return server.getAddress().getPort(); }

        void start() throws IOException {
            Files.createDirectories(dir);
            Path file = dir.resolve("state.properties");
            if (Files.isRegularFile(file)) {
                try (Reader reader = Files.newBufferedReader(file, StandardCharsets.UTF_8)) { state.load(reader); }
            }
            server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), wantedPort), 0);
            server.createContext("/api/kride/minecraft/catalog", this::catalog);
            server.createContext("/api/v1/game/minecraft/link", this::link);
            server.createContext("/api/v1/game/minecraft/players/", this::blocks);
            server.createContext("/control/", this::control);
            server.createContext("/", this::page);
            server.start();
        }

        void stop() { if (server != null) server.stop(0); }

        private synchronized void save() {
            try (Writer writer = Files.newBufferedWriter(dir.resolve("state.properties"), StandardCharsets.UTF_8)) {
                state.store(writer, "mock KRIDE state");
            } catch (IOException e) {
                note("상태를 파일에 적지 못했어요");
            }
        }

        private synchronized void note(String what) {
            events.addFirst(LocalTime.now().format(DateTimeFormatter.ofPattern("HH:mm:ss")) + "  " + what);
            while (events.size() > 30) events.removeLast();
        }

        private synchronized int number(String key, int fallback) {
            try { return Integer.parseInt(state.getProperty(key, "")); } catch (NumberFormatException e) { return fallback; }
        }

        private List<String> shapeIds() throws IOException {
            Map<String, Object> shapes = Json.map(Json.map(Json.parse(Files.readString(catalogFile, StandardCharsets.UTF_8))).get("shapes"));
            return new ArrayList<>(shapes.keySet());
        }

        private Map<String, Object> shapesByName() throws IOException {
            return Json.map(Json.map(Json.parse(Files.readString(catalogFile, StandardCharsets.UTF_8))).get("shapes"));
        }

        private boolean tokenOk(HttpExchange exchange) {
            return MOCK_TOKEN.equals(exchange.getRequestHeaders().getFirst("X-Kride-Game-Token"));
        }

        private void catalog(HttpExchange exchange) throws IOException {
            note("게임 서버가 블록 모양 자료를 받아 갔어요");
            reply(exchange, 200, "application/json", Files.readString(catalogFile, StandardCharsets.UTF_8));
        }

        private void link(HttpExchange exchange) throws IOException {
            if (!"POST".equals(exchange.getRequestMethod())) { reply(exchange, 405, "application/json", "{\"status\":\"error\"}"); return; }
            if (!tokenOk(exchange)) { note("잇기 요청: 열쇠가 달라 거절(401)"); reply(exchange, 401, "application/json", "{\"status\":\"error\"}"); return; }
            Map<String, Object> body = Json.map(Json.parseOrNull(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8)));
            String code = Json.text(body.get("code"));
            String uuid = Json.text(body.get("playerUuid"));
            String name = Json.text(body.get("playerName"));
            if (uuid == null || !uuid.matches("[0-9a-fA-F-]{36}") || name == null || !name.matches("[A-Za-z0-9_]{1,16}")) {
                reply(exchange, 400, "application/json", "{\"status\":\"error\"}");
                return;
            }
            if (!MOCK_CODE.equals(code)) {
                note(name + " 님이 틀린 코드를 입력했어요(404)");
                reply(exchange, 404, "application/json", "{\"status\":\"error\"}");
                return;
            }
            synchronized (this) { state.setProperty("link." + uuid.toLowerCase(Locale.ROOT), name); }
            save();
            note(name + " 님이 이어졌어요");
            reply(exchange, 200, "application/json", answer("{\"linked\":true,\"playerName\":\"" + name + "\"}"));
        }

        private void blocks(HttpExchange exchange) throws IOException {
            if (!tokenOk(exchange)) { note("블록 목록 요청: 열쇠가 달라 거절(401)"); reply(exchange, 401, "application/json", "{\"status\":\"error\"}"); return; }
            Matcher m = Pattern.compile("^/api/v1/game/minecraft/players/([0-9a-fA-F-]{36})/blocks$").matcher(exchange.getRequestURI().getPath());
            String name;
            synchronized (this) { name = m.matches() ? state.getProperty("link." + m.group(1).toLowerCase(Locale.ROOT)) : null; }
            if (name == null) {
                note("이어지지 않은 사람의 블록 목록 요청(404)");
                reply(exchange, 404, "application/json", "{\"status\":\"error\"}");
                return;
            }
            List<String> ids = shapeIds();
            Map<String, Object> shapes = shapesByName();
            int souvenirs = Math.min(number("souvenirs", START_SOUVENIRS), ids.size());
            int photos = Math.min(number("photos", PHOTOS.size()), PHOTOS.size());
            StringBuilder data = new StringBuilder("{\"souvenirs\":[");
            for (int i = 0; i < souvenirs; i++) {
                if (i > 0) data.append(',');
                String title = Json.text(Json.map(shapes.get(ids.get(i))).get("name"));
                // 진짜 서버와 같은 값: LOCATION = 현장에서 위치로 확인, VISIT_CHECK = 방문 체크. 번갈아 넣어 받침 색 두 가지를 다 본다.
                data.append("{\"placeKey\":\"mock-place-").append(i + 1).append("\",\"blockId\":").append(Json.quote(ids.get(i)))
                        .append(",\"title\":").append(Json.quote(title == null ? ids.get(i) : title))
                        .append(",\"collectedAtMs\":").append(1765000000000L + i)
                        .append(",\"verifiedBy\":\"").append(i % 2 == 0 ? "LOCATION" : "VISIT_CHECK").append("\"}");
            }
            data.append("],\"photoBlocks\":[");
            for (int i = 0; i < photos; i++) {
                if (i > 0) data.append(',');
                data.append(PHOTOS.get(i));
            }
            data.append("]}");
            note(name + " 님의 블록 목록을 줬어요 (받은 블록 " + souvenirs + "개, 사진 블록 " + photos + "개)");
            reply(exchange, 200, "application/json", answer(data.toString()));
        }

        private void control(HttpExchange exchange) throws IOException {
            // 이 PC 의 조종 화면에서 누른 것만 받는다(다른 웹 사이트가 몰래 누르지 못하게).
            String origin = exchange.getRequestHeaders().getFirst("Origin");
            boolean ownPage = origin == null || origin.equals("http://127.0.0.1:" + port()) || origin.equals("http://localhost:" + port());
            if (!"POST".equals(exchange.getRequestMethod()) || !ownPage) { reply(exchange, 403, "text/plain", "forbidden"); return; }
            String action = exchange.getRequestURI().getPath().substring("/control/".length());
            int ids = shapeIds().size();
            synchronized (this) {
                int souvenirs = Math.min(number("souvenirs", START_SOUVENIRS), ids);
                int photos = Math.min(number("photos", PHOTOS.size()), PHOTOS.size());
                switch (action) {
                    case "souvenir-add" -> state.setProperty("souvenirs", String.valueOf(Math.min(souvenirs + 1, ids)));
                    case "photo-remove" -> state.setProperty("photos", String.valueOf(Math.max(photos - 1, 0)));
                    case "photo-restore" -> state.setProperty("photos", String.valueOf(PHOTOS.size()));
                    case "unlink" -> state.stringPropertyNames().stream().filter(k -> k.startsWith("link.")).toList().forEach(state::remove);
                    case "reset" -> state.clear();
                    default -> { }
                }
            }
            save();
            note("조종 화면에서 누름: " + action);
            exchange.getResponseHeaders().set("Location", "/");
            exchange.sendResponseHeaders(303, -1);
            exchange.close();
        }

        private void page(HttpExchange exchange) throws IOException {
            if (!"/".equals(exchange.getRequestURI().getPath())) { reply(exchange, 404, "text/plain", "not found"); return; }
            List<String> ids = shapeIds();
            int souvenirs = Math.min(number("souvenirs", START_SOUVENIRS), ids.size());
            int photos = Math.min(number("photos", PHOTOS.size()), PHOTOS.size());
            StringBuilder linked = new StringBuilder();
            List<String> log;
            synchronized (this) {
                for (String key : state.stringPropertyNames()) if (key.startsWith("link.")) linked.append(linked.length() > 0 ? ", " : "").append(esc(state.getProperty(key)));
                log = new ArrayList<>(events);
            }
            StringBuilder html = new StringBuilder();
            html.append("<!doctype html><html lang=\"ko\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">")
                    .append("<meta http-equiv=\"refresh\" content=\"5\"><title>흉내 KRIDE 조종 화면</title><style>")
                    .append("body{font-family:system-ui,'Malgun Gothic',sans-serif;max-width:720px;margin:0 auto;padding:16px;line-height:1.6;color:#1c2430;background:#f5f7fa}")
                    .append("h1{font-size:20px}h2{font-size:16px;margin:20px 0 8px}.card{background:#fff;border:1px solid #d8dee6;border-radius:10px;padding:12px 14px;margin:10px 0}")
                    .append(".code{font:700 26px ui-monospace,Consolas,monospace;letter-spacing:2px}.row{display:flex;flex-wrap:wrap;gap:8px}")
                    .append("button{font:inherit;padding:10px 14px;border-radius:8px;border:1px solid #2b5fd9;background:#2b5fd9;color:#fff;cursor:pointer}")
                    .append("button.plain{background:#fff;color:#1c2430;border-color:#aab4c2}small,.dim{color:#5b6777}li{margin:2px 0}")
                    .append("@media(prefers-color-scheme:dark){body{background:#12161c;color:#e6eaf0}.card{background:#1b212a;border-color:#333c48}button.plain{background:#1b212a;color:#e6eaf0}small,.dim{color:#9aa6b6}}")
                    .append("</style></head><body><h1>흉내 KRIDE 조종 화면</h1>")
                    .append("<p class=\"dim\">진짜 KRIDE 서버 대신 이 PC 안에서만 답하는 연습용 서버입니다. 5초마다 저절로 새로 고쳐집니다.</p>")
                    .append("<div class=\"card\"><div>게임 채팅 창에 입력할 것</div><div class=\"code\">/kride ").append(MOCK_CODE).append("</div>")
                    .append("<small>진짜 서버와 달리 이 코드는 몇 번이든 쓸 수 있습니다.</small></div>")
                    .append("<div class=\"card\"><b>지금 상태</b><ul><li>이어진 사람: ").append(linked.length() == 0 ? "없음" : linked).append("</li>")
                    .append("<li>받은 블록: ").append(souvenirs).append("개 / 모두 ").append(ids.size()).append("개</li>")
                    .append("<li>사진 블록: ").append(photos).append("개 / 모두 ").append(PHOTOS.size()).append("개 (색 띠 · F 글자 · 작은 탑 순서)</li></ul></div>")
                    .append("<h2>눌러 보기</h2><p class=\"dim\">누른 뒤 게임에서 <b>/kride sync</b> 를 입력하거나 나갔다 다시 들어오면 반영됩니다.</p><div class=\"row\">")
                    .append(button("souvenir-add", "받은 블록 하나 더 주기", false)).append(button("photo-remove", "사진 블록 하나 지우기", false))
                    .append(button("photo-restore", "사진 블록 되돌리기", true)).append(button("unlink", "연결 끊기", true)).append(button("reset", "처음 상태로", true))
                    .append("</div><h2>방금 일어난 일</h2><div class=\"card\">");
            if (log.isEmpty()) html.append("<span class=\"dim\">아직 게임 서버가 물어본 것이 없습니다.</span>");
            else { html.append("<ul>"); for (String line : log) html.append("<li>").append(esc(line)).append("</li>"); html.append("</ul>"); }
            html.append("</div><p class=\"dim\">마인크래프트 공식 제품이 아닙니다.</p></body></html>");
            reply(exchange, 200, "text/html; charset=utf-8", html.toString());
        }

        private static String button(String action, String label, boolean plain) {
            return "<form method=\"post\" action=\"/control/" + action + "\"><button" + (plain ? " class=\"plain\"" : "") + ">" + label + "</button></form>";
        }

        private static String esc(String s) { return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;"); }

        private static String answer(String data) { return "{\"status\":\"success\",\"data\":" + data + ",\"timestamp\":\"2026-12-13T09:00:00\"}"; }

        private static void reply(HttpExchange exchange, int status, String type, String body) throws IOException {
            byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", type.contains("charset") ? type : type + "; charset=utf-8");
            exchange.getResponseHeaders().set("Cache-Control", "no-store");
            exchange.sendResponseHeaders(status, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        }

        /** 색 16가지를 세로 줄로 세운 띠. 게임에서 어떤 블록으로 바뀌는지 눈으로 본다. 첫 줄은 순수한 빨강이다. */
        static String colorStrip() {
            String[] colors = {"#ff0000", "#d32f2f", "#ff9800", "#ffeb3b", "#8bc34a", "#2e7d32", "#00bcd4", "#1e90ff",
                    "#1a237e", "#9c27b0", "#e91e63", "#795548", "#ffffff", "#9e9e9e", "#212121", "#f5deb3"};
            StringBuilder voxels = new StringBuilder();
            for (int x = 0; x < colors.length; x++) for (int y = 0; y < 3; y++) voxels.append(voxels.length() > 0 ? "," : "").append("[" + x + "," + y + ",0," + x + "]");
            return photo("mock-colors", "color strip", "[16,3,1]", "\"" + String.join("\",\"", colors) + "\"", voxels.toString());
        }

        /** 회색 판 앞에 파란 F. 입구(팻말 쪽)에서 봤을 때 F 가 바로 읽히면 앞뒤 · 좌우가 웹과 같은 것이다. */
        static String letterF() {
            StringBuilder voxels = new StringBuilder();
            for (int x = 0; x < 5; x++) for (int y = 0; y < 7; y++) voxels.append(voxels.length() > 0 ? "," : "").append("[" + x + "," + y + ",0,0]");
            for (int y = 0; y < 7; y++) voxels.append(",[0," + y + ",1,1]");
            for (int x = 1; x < 5; x++) voxels.append(",[" + x + ",6,1,1]");
            for (int x = 1; x < 4; x++) voxels.append(",[" + x + ",3,1,1]");
            return photo("mock-letter-f", "letter F", "[5,7,2]", "\"#9e9e9e\",\"#1e90ff\"", voxels.toString());
        }

        static String smallTower() {
            StringBuilder voxels = new StringBuilder();
            for (int y = 0; y < 5; y++) for (int x = 0; x < 3; x++) for (int z = 0; z < 3; z++) {
                if (y >= 3 && (x != 1 || z != 1)) continue;
                voxels.append(voxels.length() > 0 ? "," : "").append("[" + x + "," + y + "," + z + "," + (y >= 3 ? 1 : 0) + "]");
            }
            return photo("mock-tower", "small tower", "[3,5,3]", "\"#f5deb3\",\"#d32f2f\"", voxels.toString());
        }

        private static String photo(String id, String name, String size, String palette, String voxels) {
            return "{\"clientId\":\"" + id + "\",\"name\":\"" + name + "\",\"size\":" + size + ",\"palette\":[" + palette + "],\"voxels\":[" + voxels + "],\"madeAtMs\":1765000000000}";
        }

        /** 플러그인의 BlockShape.parse 와 같은 한도로 본다(한 변 32칸, 8,000칸, 색 64가지). */
        static boolean validShape(Map<String, Object> shape) {
            List<Object> size = Json.list(shape.get("size"));
            List<Object> palette = Json.list(shape.get("palette"));
            List<Object> voxels = Json.list(shape.get("voxels"));
            if (size.size() != 3 || palette.isEmpty() || palette.size() > 64 || voxels.isEmpty() || voxels.size() > 8000) return false;
            int[] s = new int[3];
            for (int i = 0; i < 3; i++) {
                s[i] = size.get(i) instanceof Number n ? n.intValue() : 0;
                if (s[i] < 1 || s[i] > 32) return false;
            }
            for (Object c : palette) if (!(c instanceof String hex) || !hex.matches("#[0-9a-fA-F]{6}")) return false;
            for (Object v : voxels) {
                List<Object> cell = Json.list(v);
                if (cell.size() != 4) return false;
                for (int i = 0; i < 4; i++) {
                    int n = cell.get(i) instanceof Number num ? num.intValue() : -1;
                    if (n < 0 || n >= (i < 3 ? s[i] : palette.size())) return false;
                }
            }
            return true;
        }
    }

    // ───────────────────────── 작은 JSON 읽기 ─────────────────────────

    /** 자바에 기본으로 들어 있지 않아 필요한 만큼만 만들었다: 객체는 Map, 배열은 List, 수는 Number(Long 또는 Double). */
    static final class Json {
        private final String s;
        private int i;

        private Json(String s) { this.s = s; }

        static Object parse(String text) {
            Json json = new Json(text == null ? "" : text);
            Object value = json.value();
            json.space();
            if (json.i != json.s.length()) throw new IllegalArgumentException("JSON 뒤에 남는 글자가 있음");
            return value;
        }

        static Object parseOrNull(String text) {
            try { return parse(text); } catch (RuntimeException notJson) { return null; }
        }

        @SuppressWarnings("unchecked")
        static Map<String, Object> map(Object o) { return o instanceof Map<?, ?> m ? (Map<String, Object>) m : Map.of(); }

        @SuppressWarnings("unchecked")
        static List<Object> list(Object o) { return o instanceof List<?> l ? (List<Object>) l : List.of(); }

        static String text(Object o) {
            if (o instanceof String str) return str;
            if (o instanceof Number n) return n instanceof Double d && d != Math.rint(d) ? d.toString() : String.valueOf(n.longValue());
            return null;
        }

        static String quote(String value) {
            StringBuilder out = new StringBuilder("\"");
            for (char c : value.toCharArray()) {
                if (c == '"' || c == '\\') out.append('\\').append(c);
                else if (c < 0x20) out.append(String.format("\\u%04x", (int) c));
                else out.append(c);
            }
            return out.append('"').toString();
        }

        private void space() { while (i < s.length() && Character.isWhitespace(s.charAt(i))) i++; }

        private Object value() {
            space();
            if (i >= s.length()) throw new IllegalArgumentException("JSON 이 비어 있음");
            char c = s.charAt(i);
            if (c == '{') {
                i++;
                Map<String, Object> map = new LinkedHashMap<>();
                space();
                if (peek('}')) return map;
                do {
                    space();
                    String key = string();
                    space();
                    expect(':');
                    map.put(key, value());
                    space();
                } while (peek(','));
                expect('}');
                return map;
            }
            if (c == '[') {
                i++;
                List<Object> list = new ArrayList<>();
                space();
                if (peek(']')) return list;
                do {
                    list.add(value());
                    space();
                } while (peek(','));
                expect(']');
                return list;
            }
            if (c == '"') return string();
            if (s.startsWith("true", i)) { i += 4; return Boolean.TRUE; }
            if (s.startsWith("false", i)) { i += 5; return Boolean.FALSE; }
            if (s.startsWith("null", i)) { i += 4; return null; }
            int start = i;
            while (i < s.length() && "+-0123456789.eE".indexOf(s.charAt(i)) >= 0) i++;
            if (start == i) throw new IllegalArgumentException("JSON 을 읽을 수 없음");
            String number = s.substring(start, i);
            try {
                if (number.matches("-?\\d{1,18}")) return Long.parseLong(number);
                return Double.parseDouble(number);
            } catch (NumberFormatException bad) {
                throw new IllegalArgumentException("JSON 의 수를 읽을 수 없음");
            }
        }

        private boolean peek(char c) {
            if (i < s.length() && s.charAt(i) == c) { i++; return true; }
            return false;
        }

        private void expect(char c) {
            if (!peek(c)) throw new IllegalArgumentException("JSON 에 '" + c + "' 가 빠짐");
        }

        private String string() {
            expect('"');
            StringBuilder out = new StringBuilder();
            while (i < s.length()) {
                char c = s.charAt(i++);
                if (c == '"') return out.toString();
                if (c != '\\') { out.append(c); continue; }
                if (i >= s.length()) break;
                char e = s.charAt(i++);
                switch (e) {
                    case 'n' -> out.append('\n');
                    case 't' -> out.append('\t');
                    case 'r' -> out.append('\r');
                    case 'b' -> out.append('\b');
                    case 'f' -> out.append('\f');
                    case 'u' -> {
                        if (i + 4 > s.length()) throw new IllegalArgumentException("JSON 글자 번호가 잘림");
                        out.append((char) Integer.parseInt(s.substring(i, i + 4), 16));
                        i += 4;
                    }
                    default -> out.append(e);
                }
            }
            throw new IllegalArgumentException("JSON 의 따옴표가 닫히지 않음");
        }
    }
}

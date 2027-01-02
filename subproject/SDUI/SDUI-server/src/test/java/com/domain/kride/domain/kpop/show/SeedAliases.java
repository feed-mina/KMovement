package com.domain.kride.domain.kpop.show;

import com.domain.kride.domain.kpop.show.service.ShowArtistMatcher.Alias;
import com.domain.kride.domain.kpop.show.service.ShowArtistMatcher.Kind;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** V142 에 적힌 별명표를 데이터베이스 없이 그대로 읽는다. 번호는 적힌 순서대로 붙인다. */
public final class SeedAliases {

    private final Map<String, Long> ids = new LinkedHashMap<>();
    private final List<Alias> aliases = new ArrayList<>();

    public SeedAliases() {
        try (var in = SeedAliases.class.getResourceAsStream("/db/migration/V142__seed_artist_alias.sql")) {
            String sql = new String(in.readAllBytes(), StandardCharsets.UTF_8), text = "(NULL|'((?:[^']|'')*)')";
            Matcher row = Pattern.compile("^\\s+\\(" + text + ", " + text + ", " + text + ", " + text + ", " + text + ", " + text + ", (true|false)\\)", Pattern.MULTILINE).matcher(sql);
            while (row.find()) {
                String slug = row.group(2);
                long id = ids.computeIfAbsent(slug, key -> ids.size() + 1L);
                aliases.add(new Alias(id, slug, Kind.valueOf(row.group(4)), row.group(6), row.group(8), row.group(10), row.group(12).replace("''", "'"), row.group(13).equals("true")));
            }
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    public List<Alias> aliases() {
        return aliases;
    }

    public int artists() {
        return ids.size();
    }

    public String slug(Long id) {
        return ids.entrySet().stream().filter(entry -> entry.getValue().equals(id)).map(Map.Entry::getKey).findFirst().orElse(null);
    }
}

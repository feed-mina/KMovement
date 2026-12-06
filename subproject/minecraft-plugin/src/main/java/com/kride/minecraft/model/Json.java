package com.kride.minecraft.model;

import com.google.gson.JsonElement;
import com.google.gson.JsonPrimitive;

/** 바깥에서 온 JSON 값을 조심해서 읽는 작은 도구. 어긋나면 예외 대신 null 을 준다. */
final class Json {
    private Json() {}

    static String text(JsonElement e) {
        if (e == null || !e.isJsonPrimitive() || !e.getAsJsonPrimitive().isString()) return null;
        String s = e.getAsString();
        return s.isEmpty() ? null : s;
    }

    /** 소수점 없는 정수만 받는다. */
    static Integer integer(JsonElement e) {
        if (e == null || !e.isJsonPrimitive()) return null;
        JsonPrimitive p = e.getAsJsonPrimitive();
        if (!p.isNumber()) return null;
        double d = p.getAsDouble();
        if (d != Math.rint(d) || Math.abs(d) > 1_000_000) return null;
        return (int) d;
    }
}

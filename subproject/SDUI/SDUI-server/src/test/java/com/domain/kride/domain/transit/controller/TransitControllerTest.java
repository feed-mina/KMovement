package com.domain.kride.domain.transit.controller;

import com.domain.kride.domain.transit.service.TransitService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.reactive.function.client.WebClient;

import java.time.Duration;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** 열쇠 없이(가상 정보) 창구 두 개가 동작하는지 본다. 바깥으로 나가는 요청은 없다. */
class TransitControllerTest {

    private MockMvc mockMvc;

    @BeforeEach
    void setUp() {
        TransitService service = new TransitService(WebClient.builder(), "", "", "", Duration.ofSeconds(1));
        mockMvc = MockMvcBuilders.standaloneSetup(new TransitController(service)).build();
    }

    @Test
    @DisplayName("열쇠가 없으면 근처 역·정류장을 가상 정보로 준다")
    void nearby_mockWithoutKeys() throws Exception {
        mockMvc.perform(get("/api/transit/nearby").param("lat", "37.5299").param("lng", "126.9648"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.subway[0].station").value("가상역 가"))
                .andExpect(jsonPath("$.subway[0].walk").value(5))
                .andExpect(jsonPath("$.bus[0].id").value("900001"))
                .andExpect(jsonPath("$.mode.subway").value("mock"))
                .andExpect(jsonPath("$.mode.bus").value("mock"));
    }

    @Test
    @DisplayName("좌표가 없거나 한국 밖이면 400")
    void nearby_rejectsMissingOrOutside() throws Exception {
        mockMvc.perform(get("/api/transit/nearby")).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("out_of_range"));
        mockMvc.perform(get("/api/transit/nearby").param("lat", "0").param("lng", "0"))
                .andExpect(status().isBadRequest());
    }

    @Test
    @DisplayName("열쇠가 없으면 전철 도착을 가상 정보 3대로 준다")
    void arrivals_subwayMock() throws Exception {
        mockMvc.perform(get("/api/transit/arrivals").param("type", "subway").param("station", "가상역 가").param("walk", "5"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.mode").value("mock"))
                .andExpect(jsonPath("$.rows.length()").value(3))
                .andExpect(jsonPath("$.rows[0].kind").value("T"))
                .andExpect(jsonPath("$.rows[0].line").value("가상선"));
    }

    @Test
    @DisplayName("버스 정류소 번호와 역 이름 모양을 검사한다")
    void arrivals_validates() throws Exception {
        mockMvc.perform(get("/api/transit/arrivals").param("type", "gbus").param("stop", "900001"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.rows[0].kind").value("B"));
        mockMvc.perform(get("/api/transit/arrivals").param("type", "gbus").param("stop", "abc"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value("bad_stop"));
        mockMvc.perform(get("/api/transit/arrivals").param("type", "subway").param("station", "<script>"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value("bad_station"));
        mockMvc.perform(get("/api/transit/arrivals").param("type", "taxi"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value("bad_type"));
    }

    @Test
    @DisplayName("열쇠 상태는 있는지 없는지만 알려 준다")
    void health() throws Exception {
        mockMvc.perform(get("/api/transit/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.real.place").value(false))
                .andExpect(jsonPath("$.real.subway").value(false));
    }
}

package com.domain.kride.domain.kpop.show.service;

import lombok.RequiredArgsConstructor;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** 매일 아침 6시 10분(한국)에 KOPIS 를 한 번 확인한다. 열쇠가 없으면 쉰다. */
@Component
@RequiredArgsConstructor
public class ShowIntakeScheduler {

    private final ShowIntakeService intake;

    @Scheduled(cron = "0 10 6 * * *", zone = "Asia/Seoul")
    public void everyMorning() {
        if (intake.ready()) intake.start("DAILY", null);
    }
}

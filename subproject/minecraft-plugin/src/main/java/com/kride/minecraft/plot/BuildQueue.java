package com.kride.minecraft.plot;

import org.bukkit.World;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.List;
import java.util.function.Consumer;

/**
 * 블록 놓기를 조금씩 나눠서 한다. 한꺼번에 놓으면 서버가 잠깐 멈추기 때문이다.
 * 서버가 한 박자(1/20초) 돌 때마다 정해진 개수만 놓는다. 그래서 블록이 아래층부터 쌓이는 것처럼 보인다.
 * 여러 사람의 일이 겹치면 개수를 고르게 나눈다.
 */
public final class BuildQueue implements Runnable {
    /** 한 번의 놓기. 실제로 무언가 바뀌었으면 true (바뀐 것만 개수로 센다). */
    public interface Op {
        boolean apply(World world);
    }

    private static final class Job {
        final List<Op> ops;
        final Runnable done;
        int next;
        boolean complained;

        Job(List<Op> ops, Runnable done) {
            this.ops = ops;
            this.done = done;
        }
    }

    private final World world;
    private final int perTick;
    private final Consumer<RuntimeException> onError;
    private final Deque<Job> jobs = new ArrayDeque<>();

    /** onError: 놓기 하나가 실패했을 때 알릴 곳. 일 하나에 한 번만 알린다. */
    public BuildQueue(World world, int perTick, Consumer<RuntimeException> onError) {
        this.world = world;
        this.perTick = Math.max(1, perTick);
        this.onError = onError;
    }

    /** 놓기 하나가 실패해도 나머지는 계속한다. 그래야 일이 끝났다는 기록이 남고 그 사람의 다음 맞추기가 막히지 않는다. */
    private boolean apply(Job job) {
        try {
            return job.ops.get(job.next++).apply(world);
        } catch (RuntimeException failed) {
            if (!job.complained) onError.accept(failed);
            job.complained = true;
            return false;
        }
    }

    /** 일을 줄 세운다. 다 끝나면 done 을 부른다. */
    public void add(List<Op> ops, Runnable done) { jobs.add(new Job(List.copyOf(ops), done)); }

    public int waiting() { return jobs.size(); }

    @Override
    public void run() {
        if (jobs.isEmpty()) return;
        int share = Math.max(1, perTick / jobs.size());
        List<Job> finished = new ArrayList<>();
        for (Job job : jobs) {
            int changed = 0;
            // 바뀌지 않는 놓기(빈 곳을 비우기 등)는 세지 않되, 한 박자에 살펴보는 수는 묶어 둔다.
            int looked = 0;
            while (job.next < job.ops.size() && changed < share && looked < share * 20) {
                if (apply(job)) changed++;
                looked++;
            }
            if (job.next >= job.ops.size()) finished.add(job);
        }
        for (Job job : finished) {
            jobs.remove(job);
            job.done.run();
        }
    }

    /** 서버를 끌 때: 남은 일을 한 번에 마친다. 끝났다는 기록까지 남겨 다음에 다시 세우지 않게 한다. */
    public void finishNow() {
        while (!jobs.isEmpty()) {
            Job job = jobs.poll();
            while (job.next < job.ops.size()) apply(job);
            job.done.run();
        }
    }
}

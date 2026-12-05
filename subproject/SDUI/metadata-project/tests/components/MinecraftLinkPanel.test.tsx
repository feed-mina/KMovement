import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import MinecraftLinkPanel from '@/components/plugins/travel/MinecraftLinkPanel';

const mockedFetch = jest.fn();
global.fetch = mockedFetch as unknown as typeof fetch;
const ok = (data: unknown) => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ data }) });
const fail = (status: number) => Promise.resolve({ ok: false, status, json: () => Promise.resolve({ message: 'x' }) });
const OPEN = { open: true, serverAddress: 'mc.example.test', linked: false, playerName: null, linkedAtMs: null, code: null, codeExpiresAtMs: null };
const WITH_CODE = { ...OPEN, code: 'ABCD2345', codeExpiresAtMs: Date.UTC(2026, 11, 5, 3, 10) };
const LINKED = { ...OPEN, linked: true, playerName: 'Steve', linkedAtMs: Date.UTC(2026, 11, 5, 3) };

beforeEach(() => { mockedFetch.mockReset(); });

describe('마인크래프트 연결 칸', () => {
    it('게임 서버를 아직 열지 않았으면 아무것도 보이지 않는다', async () => {
        mockedFetch.mockReturnValueOnce(ok({ ...OPEN, open: false }));
        const { container } = render(<MinecraftLinkPanel />);
        await screen.findByText(() => true).catch(() => undefined);
        expect(container).toBeEmptyDOMElement();
    });

    it('상태를 읽지 못해도 아무것도 보이지 않는다', async () => {
        mockedFetch.mockReturnValueOnce(fail(404));
        const { container } = render(<MinecraftLinkPanel />);
        await Promise.resolve();
        expect(container).toBeEmptyDOMElement();
    });

    it('연결 코드를 받으면 코드와 입력 방법이 보인다', async () => {
        mockedFetch.mockReturnValueOnce(ok(OPEN)).mockReturnValueOnce(ok(WITH_CODE));
        render(<MinecraftLinkPanel />);

        fireEvent.click(await screen.findByRole('button', { name: '연결 코드 받기' }));

        expect(await screen.findByLabelText('연결 코드')).toHaveTextContent('ABCD2345');
        expect(screen.getByText('/kride ABCD2345')).toBeInTheDocument();
        expect(screen.getByText('mc.example.test')).toBeInTheDocument();
        expect(mockedFetch.mock.calls[1][0]).toBe('/api/v1/travel/me/minecraft-link/code');
        expect(mockedFetch.mock.calls[1][1].method).toBe('POST');
    });

    it('게임에서 코드를 입력한 뒤 확인하면 연결된 게임 계정이 보인다', async () => {
        mockedFetch.mockReturnValueOnce(ok(WITH_CODE)).mockReturnValueOnce(ok(LINKED));
        render(<MinecraftLinkPanel />);

        fireEvent.click(await screen.findByRole('button', { name: '연결됐는지 확인' }));

        expect(await screen.findByText('연결됨')).toBeInTheDocument();
        expect(screen.getByText('Steve')).toBeInTheDocument();
        expect(screen.queryByLabelText('연결 코드')).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: '다른 게임 계정으로 바꾸기' })).toBeInTheDocument();
    });

    it('연결을 끊으면 처음 모습으로 돌아간다', async () => {
        mockedFetch.mockReturnValueOnce(ok(LINKED)).mockReturnValueOnce(ok(OPEN));
        render(<MinecraftLinkPanel />);

        fireEvent.click(await screen.findByRole('button', { name: '연결 끊기' }));

        expect(await screen.findByRole('button', { name: '연결 코드 받기' })).toBeInTheDocument();
        expect(mockedFetch.mock.calls[1][1].method).toBe('DELETE');
        expect(screen.queryByText('연결됨')).not.toBeInTheDocument();
    });

    it('코드를 받지 못하면 이유를 알리고 다시 누를 수 있다', async () => {
        mockedFetch.mockReturnValueOnce(ok(OPEN)).mockReturnValueOnce(fail(503));
        render(<MinecraftLinkPanel />);

        fireEvent.click(await screen.findByRole('button', { name: '연결 코드 받기' }));

        expect(await screen.findByRole('alert')).toHaveTextContent('연결 코드를 받지 못했어요');
        expect(screen.getByRole('button', { name: '연결 코드 받기' })).toBeEnabled();
    });
});

import React from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { DynamicEngine, useOnboardingStore } from '@kride/core';
import type { PrimitiveRegistry } from '@kride/core';
import { artistImageCandidates, artistImagePath, artistInitials, webOrigin } from '../artistImage';
import { KrideNextButtonLeaf, REGION_LIMIT, SelectionCardLeaf } from '../composites';
import { rnPrimitives, translateClassName } from '../primitives';
import { LightSurfaceContext } from '../tone';
import { LoginRequiredScreen } from '../screens/NoticeScreens';
import KpopProductsNativeScreen, { fetchPublicProductCandidates } from '../screens/KpopProductsNativeScreen';

/**
 * 0.3.3 (2026-12-15): onboarding steps 1~3, K-POP 상품, the login-only notice
 * and the home login strip were brought in line with the web screens.
 */

const API = 'https://api.example';

const jsonResponse = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  ({
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name: string) => headers[name] ?? headers[name.toLowerCase()] ?? null },
    json: async () => body,
  }) as unknown as Response;

// Test primitives: every Box shows its class list as its testID, so the tree
// the engine builds can be read back without NativeWind.
const testPrimitives: PrimitiveRegistry = {
  Box: ({ className, children, onPress }) =>
    onPress ? (
      <Pressable testID={className} onPress={onPress}>{children}</Pressable>
    ) : (
      <View testID={className}>{children}</View>
    ),
  Txt: ({ children }) => <Text>{children}</Text>,
  Btn: ({ children, onPress }) => (
    <Pressable onPress={onPress}>
      <Text>{children}</Text>
    </Pressable>
  ),
};

const NameLeaf = ({ data }: { data?: { name?: string } }) => <Text>{data?.name}</Text>;

describe('grid repeater (web renderGridRepeater rule)', () => {
  it('puts a grid list in one wrapper with one cell per item', () => {
    const metadata = [
      {
        componentId: 'intro2_artist_grid',
        componentType: 'GROUP',
        refDataId: 'artists',
        groupDirection: 'ROW',
        cssClass: 'kride-artist-grid flex-wrap',
        children: [{ componentId: 'artist_card', componentType: 'NAME' }],
      },
    ];
    render(
      <DynamicEngine
        metadata={metadata as never}
        screenId="KRIDE_INTRO2"
        pageData={{ artists: [{ name: 'BTS' }, { name: 'IVE' }, { name: 'aespa' }] }}
        formData={{}}
        setFormData={jest.fn()}
        onChange={jest.fn()}
        onAction={jest.fn()}
        primitives={testPrimitives}
        componentMap={{ NAME: NameLeaf } as never}
      />,
    );
    const wrappers = screen.getAllByTestId(/kride-artist-grid/);
    expect(wrappers).toHaveLength(1);
    expect(screen.getAllByTestId('grid-item grid-item-intro2_artist_grid')).toHaveLength(3);
    expect(screen.getByText('aespa')).toBeTruthy();
  });
});

describe('class translation', () => {
  it('gives each grid cell the web column width', () => {
    expect(translateClassName('grid-item grid-item-intro2_artist_grid')).toContain('w-1/3');
    expect(translateClassName('grid-item grid-item-intro3_region_grid')).toContain('w-1/4');
  });

  it('pads every onboarding step card the same way and drops the old full-height dark root', () => {
    const intro1 = translateClassName('group-intro1_root min-h-screen bg-black flex flex-col kride-intro1-root flex-col-layout');
    const intro3 = translateClassName('group-intro3_root min-h-screen bg-black flex flex-col px-6 pt-12 pb-8 flex-col-layout');
    expect(intro1).toBe(intro3);
    expect(intro1).toContain('px-7');
    expect(intro1).not.toContain('min-h-screen');
    expect(intro1).not.toContain('bg-black');
  });

  it('turns the home login card into one low strip with the title and link side by side', () => {
    const strip = translateClassName('group-main_bento_login_grp bento-card bento-card-login-banner col-span-3 flex-col-layout');
    expect(strip).not.toContain('min-h-36');
    expect(strip).toContain('flex-row');
    const body = translateClassName('group-main_bento_login_body bento-card-login-banner__body flex-col-layout');
    expect(body).toContain('flex-row');
    expect(body).toContain('justify-between');
    expect(body).not.toContain('flex-col');
  });
});

describe('home login strip', () => {
  it('hides the round arrow inside the strip, like the web', () => {
    const { Box, Txt } = rnPrimitives;
    render(
      <Box className="bento-card bento-card-login-banner">
        <Box className="bento-card-login-banner__body">
          <Txt className="bento-card-login-banner__title">로그인하면 코스와 저장 목록이 유지돼요</Txt>
          <Txt className="bento-card-login-banner__link">로그인 하러가기 →</Txt>
        </Box>
        <Txt className="bento-card-arrow">→</Txt>
      </Box>,
    );
    expect(screen.getByText('로그인 하러가기 →')).toBeTruthy();
    expect(screen.queryByText('→')).toBeNull();
  });

  it('keeps the arrow on the other home cards', () => {
    const { Box, Txt } = rnPrimitives;
    render(
      <Box className="bento-card bento-card-dark">
        <Txt className="bento-card-arrow">→</Txt>
      </Box>,
    );
    expect(screen.getByText('→')).toBeTruthy();
  });
});

describe('home AI chat cards', () => {
  it('turns the two AI cards into light tiles stacked in one column, like the web', () => {
    expect(translateClassName('group-main_ai_chat_grid main-ai-chat-grid col-span-3 flex-row-layout')).toBe(
      'w-full flex-col gap-3',
    );
    const en = translateClassName('group-main_bento_tutorial_grp bento-card bento-card-ai bento-card-ai-en flex-col-layout');
    expect(en).toContain('bg-[#FDFBF7]');
    expect(en).toContain('border-[#EAE5D9]');
    expect(translateClassName('bento-card bento-card-ai bento-card-ai-ja')).toContain('bg-[#FFF5F6]');
  });

  it('writes the title and line in the card colour, with the PREMIUM tag', () => {
    const { Box, Txt } = rnPrimitives;
    render(
      <>
        <Box className="bento-card bento-card-ai bento-card-ai-en">
          <Box className="bento-card-body">
            <Txt className="bento-card-title premium-badge" testID="en-title">AI 영어 채팅</Txt>
            <Txt className="bento-card-desc" testID="en-desc">AI와 영어 대화 연습을 시작해요.</Txt>
          </Box>
        </Box>
        <Box className="bento-card bento-card-ai bento-card-ai-ja">
          <Txt className="bento-card-title premium-badge" testID="ja-title">AI 일본어 채팅</Txt>
        </Box>
        <Box className="bento-card bento-card-dark">
          <Txt className="bento-card-title" testID="dark-title">커뮤니티</Txt>
        </Box>
      </>,
    );
    const cls = (id: string) => String(screen.getByTestId(id).props.className);
    expect(cls('en-title')).toContain('text-[#0A0A0A]');
    expect(cls('en-title')).not.toContain('text-white');
    expect(cls('en-desc')).toContain('text-[#454340]');
    expect(cls('ja-title')).toContain('text-[#8B0610]');
    expect(cls('dark-title')).toContain('text-white');
    expect(screen.getAllByText('PREMIUM')).toHaveLength(2);
  });
});

describe('artist photos', () => {
  it('uses the same packaged file names as the web', () => {
    expect(artistImagePath('', 'BTS')).toBe('/artists/BTS.jpg');
    expect(artistImagePath('/artists/IVE.jpg', 'IVE')).toBe('/artists/IVE.jpg');
  });

  it('asks the web host for a small copy first, then the original file', () => {
    expect(webOrigin(API)).toBe('https://api.example');
    const [small, original] = artistImageCandidates('/artists/BTS.jpg', 'BTS', API);
    expect(small).toBe('https://api.example/_next/image?url=%2Fartists%2FBTS.jpg&w=256&q=75');
    expect(original).toBe('https://api.example/artists/BTS.jpg');
    expect(artistImageCandidates('https://cdn.example/x.jpg', 'X', API)).toEqual(['https://cdn.example/x.jpg']);
  });

  it('falls back to initials when there is no photo', () => {
    expect(artistInitials('Stray Kids')).toBe('SK');
    expect(artistInitials('')).toBe('?');
  });
});

describe('SelectionCardLeaf', () => {
  beforeEach(() => act(() => useOnboardingStore.getState().reset()));

  const regionMeta = { componentId: 'region_card', cssClass: 'chip' };

  it('lets one region be chosen, like the course server', () => {
    // The course server plans one region per course (unsupported_conditions otherwise).
    expect(REGION_LIMIT).toBe(1);
    const regions = [
      { id: 1, name: '서울' },
      { id: 2, name: '부산' },
    ];
    render(
      <LightSurfaceContext.Provider value>
        {regions.map((r) => (
          <SelectionCardLeaf key={r.id} id={`r${r.id}`} meta={regionMeta} data={r} onAction={jest.fn()} />
        ))}
      </LightSurfaceContext.Provider>,
    );
    fireEvent.press(screen.getByLabelText('서울'));
    // The second chip is switched off: it can't be pressed at all.
    expect(() => fireEvent.press(screen.getByLabelText('부산'))).toThrow();
    expect(useOnboardingStore.getState().selectedRegions.map((r: { name: string }) => r.name)).toEqual(['서울']);
    expect(screen.getByLabelText('부산').props.accessibilityState).toMatchObject({ disabled: true, selected: false });
  });

  it('draws an artist as a round photo tile with the name', () => {
    render(
      <LightSurfaceContext.Provider value>
        <SelectionCardLeaf
          id="a1"
          meta={{ componentId: 'artist_card', cssClass: 'circle' }}
          data={{ id: 1, name: 'BTS', imageUrl: '/artists/BTS.jpg' }}
          apiBase={API}
          onAction={jest.fn()}
        />
      </LightSurfaceContext.Provider>,
    );
    expect(screen.getByTestId('artist-photo')).toBeTruthy();
    expect(screen.getByText('BTS')).toBeTruthy();
  });
});

describe('KrideNextButtonLeaf', () => {
  it('sits in a bar under the choices like the web next bar', () => {
    const onAction = jest.fn();
    render(<KrideNextButtonLeaf id="intro3_next" meta={{ labelText: '다음' }} formData={{}} onAction={onAction} />);
    expect(screen.getByTestId('kride-next-bar')).toBeTruthy();
    fireEvent.press(screen.getByText('다음'));
    expect(onAction).toHaveBeenCalled();
  });
});

describe('LoginRequiredScreen', () => {
  it('offers Kakao login first, like the web login card', () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined as never);
    render(<LoginRequiredScreen title="내 여행 목록" apiBase={API} onLogin={jest.fn()} onHome={jest.fn()} />);
    fireEvent.press(screen.getByText('카카오로 시작하기'));
    expect(open).toHaveBeenCalledWith('https://api.example/api/kakao/authorize?state=app');
    expect(screen.getByText('이메일로 로그인하기')).toBeTruthy();
    open.mockRestore();
  });
});

describe('K-POP 상품 (web PublicProductCatalogScreen)', () => {
  const originalFetch = global.fetch;
  afterEach(() => {
    global.fetch = originalFetch;
  });

  const candidate = {
    id: 11,
    productName: '응원봉 키링',
    brandName: 'KRIDE',
    status: 'VERIFIED',
  };

  it('asks for the public list without cookies and checks the policy header', async () => {
    const fetchMock = jest.fn().mockResolvedValue(
      jsonResponse(200, { data: [candidate] }, { 'X-Candidate-Policy': 'public-evidence-v1' }),
    );
    global.fetch = fetchMock as never;
    const rows = await fetchPublicProductCandidates(API, { q: '키링' });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain('/api/v1/kpop/product-candidates?');
    expect(url).toContain('view=public');
    expect(url).toContain('limit=20');
    expect(url).toContain('q=%ED%82%A4%EB%A7%81');
    expect(init).toMatchObject({ credentials: 'omit' });
    expect(rows).toHaveLength(1);
  });

  it('refuses an answer without the public policy header', async () => {
    global.fetch = jest.fn().mockResolvedValue(jsonResponse(200, { data: [candidate] })) as never;
    await expect(fetchPublicProductCandidates(API, {})).rejects.toThrow();
  });

  it('draws the light web layout and lists what the server returns', async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValue(
        jsonResponse(200, { data: [candidate] }, { 'X-Candidate-Policy': 'public-evidence-v1' }),
      ) as never;
    render(<KpopProductsNativeScreen apiBase={API} initial={{ q: '', artistId: '', eventId: '' }} onNavigate={jest.fn()} />);
    expect(screen.getByText('사진 속 아이템 찾기')).toBeTruthy();
    expect(screen.getByText('상품명·브랜드')).toBeTruthy();
    await waitFor(() => expect(screen.getByText('공개 후보 1개')).toBeTruthy());
  });
});

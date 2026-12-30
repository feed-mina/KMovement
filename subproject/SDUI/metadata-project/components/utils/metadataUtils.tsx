/**
 * 트리 구조의 메타데이터를 일렬로 펴주는 함수
 * @param items - 메타데이터 배열
 * @returns 평면화된 메타데이터 배열
 */
export const flattenMetadata = (items: any[] = []): any[] => {
    let result: any[] = [];

    items.forEach(item => {
        result.push(item);
        if (item.children && item.children.length > 0) {
            result = result.concat(flattenMetadata(item.children));
        }
    });

    return result;
};

/**
 * 폼 데이터에서 이 화면의 컴포넌트가 다루는 값만 골라내는 함수
 * @param flatMeta - 평면화된 메타데이터 배열
 * @param formData - 화면이 들고 있는 전체 값 (조회 결과가 섞여 있을 수 있음)
 * @param extraKeys - 컴포넌트가 없어도 함께 보낼 키
 */
export const pickBoundFormData = (
    flatMeta: any[],
    formData: Record<string, any>,
    extraKeys: string[] = [],
): Record<string, any> => {
    const allowed = new Set<string>(extraKeys);
    flatMeta.forEach(item => {
        // 입력 컴포넌트가 onChange에 쓰는 키와 같은 순서로 정한다.
        const key = item.ref_data_id || item.refDataId || item.component_id || item.componentId;
        if (key) allowed.add(key);
    });
    return Object.fromEntries(Object.entries(formData).filter(([key]) => allowed.has(key)));
};

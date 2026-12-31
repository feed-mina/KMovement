import { useCallback, useEffect } from 'react';
import { AppState } from 'react-native';
import { useSessionStore } from '@kride/core';
import { sessionOwner } from '../travel/tripStore';
import { openBlockBook, syncBlockBook, useBlockBookStore } from './blockBook';

/** 로그인한 사람의 도감을 열고, 화면이 열려 있는 동안 계정과 맞춘다. */
export function useBlockBook(apiBase: string) {
  const owner = useSessionStore(sessionOwner);
  const book = useBlockBookStore();
  const refresh = useCallback(async () => {
    if (owner === undefined) return;
    await openBlockBook(owner);
    await syncBlockBook(apiBase);
  }, [apiBase, owner]);

  useEffect(() => {
    void refresh();
    const listener = AppState.addEventListener('change', (next) => {
      if (next === 'active') void refresh();
    });
    return () => listener.remove();
  }, [refresh]);

  const saveNote = !book.owner
    ? book.guestCanMove
      ? '받은 블록은 이 휴대폰에 저장돼요. 로그인하면 계정에도 저장돼요.'
      : '로그인하지 않고 받은 블록은 이 휴대폰에만 저장돼요.'
    : book.sync === 'done'
      ? '받은 블록은 내 계정에 저장돼요.'
      : book.sync === 'failed'
        ? '아직 계정에 올리지 못했어요. 이 휴대폰에는 저장돼 있어요.'
        : '계정과 맞추는 중이에요.';
  return { ready: book.ready && book.owner === owner, unreadable: book.unreadable, blocks: book.blocks, saveNote, refresh };
}

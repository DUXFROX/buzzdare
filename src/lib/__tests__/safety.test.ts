import { parseBlocks, REPORT_REASONS } from '../safety';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));

describe('safety', () => {
  it('reads the blocked players and skips anything odd', () => {
    expect(
      parseBlocks([
        { user_id: 'u1', pseudo: 'Lea', avatar_path: null, blocked_at: '2026-12-15T12:00:00Z' },
        { user_id: 'u2', pseudo: 'Tom', avatar_path: 'u2/a.jpg' },
        { pseudo: 'no id' },
        'nope',
      ]),
    ).toEqual([
      { userId: 'u1', pseudo: 'Lea', avatarPath: null },
      { userId: 'u2', pseudo: 'Tom', avatarPath: 'u2/a.jpg' },
    ]);
    expect(parseBlocks(null)).toEqual([]);
  });

  it('offers the same reasons as the server', () => {
    expect(REPORT_REASONS).toEqual(['inappropriate', 'harassment', 'dangerous', 'spam', 'other']);
  });
});

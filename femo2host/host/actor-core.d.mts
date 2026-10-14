/**
 * actor-core.d.mts — 演员绑定账·宿主侧客户端类型（正身见 actor-core.mjs）。
 */

export interface ActorEntryView {
  sid: string
  host?: string
  type?: 'ai' | 'human'
  user_id?: string
}

export interface ActorPreferencesView {
  ok: true
  bindings: Record<string, ActorEntryView>
  hosts: Record<string, Record<string, { actor: string }>>
}

export declare function actorPreferenceSet(
  femoRoot: string,
  host: string,
  sid: string,
  actor: string | null,
  opts?: { type?: 'ai' | 'human' | ''; userId?: string },
): Promise<{ ok: boolean; error?: string }>
export declare function actorPreferencesView(femoRoot: string): Promise<ActorPreferencesView>

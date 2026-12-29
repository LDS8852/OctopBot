import type { AgentSummary } from '@/core/api/types';
import { secondaryMatchTier, textMatchTier } from '@/utils/pinyin-search';

/**
 * Filter and rank an expert roster by a free-text query. Pure, so it runs
 * in the search field on every keystroke (search-fields.md: start search
 * as soon as a person types) instead of waiting for a submit.
 *
 * The name matches by exact / prefix / pinyin initials / full pinyin /
 * substring / in-order fuzzy characters (see `textMatchTier`); the
 * description, machine id and cloud-collab link name match by substring
 * and pinyin one tier below a name substring. Within a tier, experts used
 * more recently (epoch ms per agent id, when the caller knows it) come
 * first, then name order — so the list is stable between keystrokes. An
 * empty query returns the roster untouched.
 */
export function filterAgents(
  agents: AgentSummary[],
  query: string,
  recentActivity?: ReadonlyMap<string, number>,
): AgentSummary[] {
  if (!query.trim()) {
    return agents;
  }
  const ranked: { agent: AgentSummary; tier: number }[] = [];
  for (const agent of agents) {
    let tier = textMatchTier(agent.name, query);
    if (tier === null || tier > 6) {
      for (const part of [agent.description, agent.agent_id, agent.bridge_connection_name]) {
        if (typeof part !== 'string') {
          continue;
        }
        const secondary = secondaryMatchTier(part, query);
        if (secondary !== null && (tier === null || secondary < tier)) {
          tier = secondary;
        }
      }
    }
    if (tier !== null) {
      ranked.push({ agent, tier });
    }
  }
  return ranked
    .sort((a, b) => {
      if (a.tier !== b.tier) {
        return a.tier - b.tier;
      }
      const aRecent = recentActivity?.get(a.agent.agent_id) ?? 0;
      const bRecent = recentActivity?.get(b.agent.agent_id) ?? 0;
      if (aRecent !== bRecent) {
        return bRecent - aRecent;
      }
      return a.agent.name.localeCompare(b.agent.name);
    })
    .map(({ agent }) => agent);
}

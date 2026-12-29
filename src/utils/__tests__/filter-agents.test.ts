import type { AgentSummary } from '@/core/api/types';

import { filterAgents } from '../filter-agents';

function agent(overrides: Partial<AgentSummary> & { name: string }): AgentSummary {
  return {
    id: overrides.name,
    agent_id: overrides.agent_id ?? overrides.name.toLowerCase(),
    description: null,
    kind: 'expert',
    state: 'idle',
    default_model: null,
    icon_name: null,
    icon_url: null,
    color: null,
    welcome_message: null,
    is_shared: false,
    owner_username: null,
    unread_count: 0,
    ...overrides,
  };
}

const roster = [
  agent({ name: 'Ops Bot', description: 'Container and disk diagnostics' }),
  agent({ name: 'Docs Helper', description: 'Writes 运维 scripts' }),
  agent({ name: 'Analyst', agent_id: 'data-analyst', description: null }),
];

describe('filterAgents', () => {
  it('returns the roster untouched for an empty or blank query', () => {
    expect(filterAgents(roster, '')).toBe(roster);
    expect(filterAgents(roster, '   ')).toBe(roster);
  });

  it('matches the name case-insensitively', () => {
    expect(filterAgents(roster, 'ops').map(a => a.name)).toEqual(['Ops Bot']);
    expect(filterAgents(roster, 'ANALYST').map(a => a.name)).toEqual(['Analyst']);
  });

  it('matches the description, including non-Latin text', () => {
    expect(filterAgents(roster, 'disk').map(a => a.name)).toEqual(['Ops Bot']);
    expect(filterAgents(roster, '运维').map(a => a.name)).toEqual(['Docs Helper']);
  });

  it('matches a cloud-collab link name', () => {
    const remote = agent({
      name: 'Peer',
      agent_id: 'bridge:cid:peer',
      bridge: true,
      bridge_connection_name: 'Lab',
    });
    expect(filterAgents([remote], 'lab').map(item => item.name)).toEqual(['Peer']);
  });

  it('matches the agent id when the name says nothing', () => {
    expect(filterAgents(roster, 'data-').map(a => a.name)).toEqual(['Analyst']);
  });

  it('does not match a null description', () => {
    expect(filterAgents(roster, 'null')).toEqual([]);
  });
});

describe('filterAgents pinyin and ranking', () => {
  const mixed = [
    agent({ name: '代码助手', agent_id: 'coder', description: '写代码、查问题' }),
    agent({ name: '文档助手', agent_id: 'docs', description: '整理文档' }),
    agent({ name: '运维专家', agent_id: 'ops-zh', description: '服务器巡检' }),
    agent({ name: 'Data Analyst', agent_id: 'data', description: '代码评审' }),
  ];
  const names = (rows: AgentSummary[]) => rows.map(a => a.name);

  it('matches Chinese names by initials and full pinyin', () => {
    expect(names(filterAgents(mixed, 'dm'))).toEqual(['代码助手', 'Data Analyst']);
    // Data Analyst only matches through its description's pinyin, so it ranks last.
    expect(names(filterAgents(mixed, 'daima'))).toEqual(['代码助手', 'Data Analyst']);
    expect(names(filterAgents(mixed, 'dai ma'))).toEqual(['代码助手', 'Data Analyst']);
    expect(names(filterAgents(mixed, 'yw'))).toEqual(['运维专家']);
    expect(names(filterAgents(mixed, 'yunwei'))).toEqual(['运维专家']);
  });

  it('matches Chinese substrings and ranks a name hit over a description hit', () => {
    expect(names(filterAgents(mixed, '代码'))).toEqual(['代码助手', 'Data Analyst']);
    expect(names(filterAgents(mixed, '助手'))).toEqual(['代码助手', '文档助手']);
  });

  it('ranks exact, prefix, initials and fuzzy in tier order', () => {
    const tiers = [
      agent({ name: 'xdmx', agent_id: 'sub' }),
      agent({ name: '代码助手', agent_id: 'initials' }),
      agent({ name: 'dm', agent_id: 'exact' }),
      agent({ name: 'dm helper', agent_id: 'prefix' }),
    ];
    expect(filterAgents(tiers, 'dm').map(a => a.agent_id)).toEqual([
      'exact',
      'prefix',
      'initials',
      'sub',
    ]);
  });

  it('breaks tier ties by recent activity, then name', () => {
    const recent = new Map([
      ['docs', 2000],
      ['coder', 1000],
    ]);
    expect(names(filterAgents(mixed, '助手', recent))).toEqual(['文档助手', '代码助手']);
  });

  it('matches English fuzzily and ignores case, spaces and hyphens', () => {
    expect(names(filterAgents(mixed, 'DA'))).toContain('Data Analyst');
    expect(names(filterAgents(mixed, 'data-analyst'))).toEqual(['Data Analyst']);
    expect(names(filterAgents(mixed, 'dta'))).toEqual(['Data Analyst']);
  });

  it('does not fuzzy-match a single character', () => {
    expect(filterAgents([agent({ name: '代码助手' })], 'q')).toEqual([]);
  });
});

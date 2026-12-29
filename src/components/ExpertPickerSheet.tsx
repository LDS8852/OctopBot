import { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Check, Search } from 'lucide-react-native';

import { AgentAvatar } from '@/components/AgentAvatar';
import { BottomSheet } from '@/components/BottomSheet';
import { ListGroup } from '@/components/List';
import { EmptyState, LoadErrorState, RefreshNotice, SkeletonList } from '@/components/ListStates';
import { PressableHighlight } from '@/components/PressableHighlight';
import { SearchField } from '@/components/SearchField';
import { groupExpertsByConnection } from '@/core/bridge/roster';
import type { AgentSummary } from '@/core/api/types';
import type { LoadErrorKind } from '@/core/api/load-error';
import { useI18n } from '@/i18n/I18nProvider';
import { haptics } from '@/platform/haptics';
import { filterAgents } from '@/utils/filter-agents';
import { formatRelativeTime } from '@/utils/relative-time';
import { remoteExpertTag } from '@/utils/remote-expert';
import { continuousCorners, layout, radius, typeScale, useTokens } from '@/theme';

/** Live state per expert, derived by the caller from the drawer groups. */
export interface ExpertActivity {
  /** A conversation with this expert is replying right now. */
  replying: boolean;
  /** Epoch ms of the expert's most recent conversation; null when none. */
  lastActive: number | null;
}

interface ExpertPickerSheetProps {
  visible: boolean;
  onClose: () => void;
  title: string;
  subtitle: string;
  agents: AgentSummary[];
  rosterLoaded: boolean;
  rosterError: LoadErrorKind | null;
  onRetryRoster: () => void;
  /** The expert already in use; its row carries the current marker. */
  selectedAgentId: string | null;
  activityByAgent: ReadonlyMap<string, ExpertActivity>;
  onPick: (agent: AgentSummary) => void;
}

const RECENT_LIMIT = 6;

/**
 * Searchable expert roster sheet, shared by the chat-home selector (switch
 * expert, resuming their bound conversation) and every 新建对话 entry
 * (pick first, then a blank conversation with that expert). Search matches
 * name, description and pinyin; 最近使用 shortcuts the experts with the
 * freshest conversations. The search field never autofocuses — the sheet
 * opens to browse, and the keyboard would cover most of the roster.
 */
export function ExpertPickerSheet({
  visible,
  onClose,
  title,
  subtitle,
  agents,
  rosterLoaded,
  rosterError,
  onRetryRoster,
  selectedAgentId,
  activityByAgent,
  onPick,
}: ExpertPickerSheetProps) {
  const t = useTokens();
  const { t: strings } = useI18n();
  const [query, setQuery] = useState('');
  const searching = query.trim().length > 0;
  // Relative times count from when the sheet opened; closing clears the
  // search so the next open starts from the full roster.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (visible) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- syncing to the sheet's open lifecycle
      setNow(Date.now());
    } else {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- syncing to the sheet's close lifecycle
      setQuery('');
    }
  }, [visible]);

  const recentActivity = useMemo(() => {
    const map = new Map<string, number>();
    for (const [agentId, activity] of activityByAgent) {
      if (activity.lastActive !== null) {
        map.set(agentId, activity.lastActive);
      }
    }
    return map;
  }, [activityByAgent]);

  const recentAgents = useMemo(
    () =>
      agents
        .filter(agent => recentActivity.has(agent.agent_id))
        .sort(
          (a, b) => (recentActivity.get(b.agent_id) ?? 0) - (recentActivity.get(a.agent_id) ?? 0),
        )
        .slice(0, RECENT_LIMIT),
    [agents, recentActivity],
  );

  const results = useMemo(
    () => filterAgents(agents, query, recentActivity),
    [agents, query, recentActivity],
  );
  const grouped = useMemo(
    () => groupExpertsByConnection(agents, strings.experts.localGroup),
    [agents, strings.experts.localGroup],
  );
  const showGroupHeaders = agents.some(agent => agent.bridge);

  const renderRow = (agent: AgentSummary, last: boolean) => (
    <ExpertRow
      key={agent.agent_id}
      agent={agent}
      query={searching ? query : ''}
      selected={selectedAgentId === agent.agent_id}
      activity={activityByAgent.get(agent.agent_id)}
      now={now}
      last={last}
      onPress={() => {
        haptics.selection();
        onPick(agent);
      }}
    />
  );

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      dismissLabel={strings.a11y.closeSheet}
      title={title}
      subtitle={subtitle}
      scroll
      testID="expert-sheet"
    >
      <View style={styles.body}>
        <SearchField
          value={query}
          onChangeText={setQuery}
          placeholder={strings.chatHome.searchExperts}
          clearLabel={strings.drawer.clearSearch}
          testID="expert-search"
        />

        {rosterError !== null && agents.length === 0 ? (
          <LoadErrorState
            title={strings.experts.errorTitle}
            error={rosterError}
            onRetry={onRetryRoster}
            retryTestID="expert-sheet-error"
          />
        ) : !rosterLoaded && agents.length === 0 ? (
          <SkeletonList rows={4} />
        ) : agents.length === 0 ? (
          <Text style={[styles.empty, { color: t.textSecondary }]}>
            {strings.chatHome.noExperts}
          </Text>
        ) : searching ? (
          results.length > 0 ? (
            <>
              <Text
                accessibilityRole="header"
                style={[styles.resultCount, { color: t.textTertiary }]}
              >
                {strings.chatHome.expertResults(results.length)}
              </Text>
              <ListGroup>
                {results.map((agent, index) => renderRow(agent, index === results.length - 1))}
              </ListGroup>
            </>
          ) : (
            <View testID="expert-search-empty">
              <EmptyState
                icon={<Search size={22} color={t.textTertiary} />}
                title={strings.chatHome.noExpertResults}
                hint={strings.chatHome.noExpertResultsHint}
                inline
              />
            </View>
          )
        ) : (
          <>
            {recentAgents.length > 0 ? (
              <View style={styles.recentBlock}>
                <Text
                  accessibilityRole="header"
                  style={[styles.resultCount, { color: t.textTertiary }]}
                >
                  {strings.chatHome.recentExperts}
                </Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  showsVerticalScrollIndicator={false}
                  contentContainerStyle={styles.recentRow}
                  keyboardShouldPersistTaps="handled"
                >
                  {recentAgents.map(agent => (
                    <PressableHighlight
                      key={agent.agent_id}
                      accessibilityRole="button"
                      accessibilityLabel={agent.name}
                      testID={`expert-recent-${agent.agent_id}`}
                      highlightInset="flush"
                      highlightRadius={radius.card}
                      style={[styles.recentChip, { backgroundColor: t.overlaySubtle }]}
                      onPress={() => {
                        haptics.selection();
                        onPick(agent);
                      }}
                    >
                      <AgentAvatar
                        name={agent.name}
                        iconName={agent.icon_name}
                        iconUrl={agent.icon_url}
                        color={agent.color}
                        size={20}
                        fallbackTextSecondary={t.textSecondary}
                      />
                      <Text style={[styles.recentName, { color: t.textBody }]} numberOfLines={1}>
                        {agent.name}
                      </Text>
                    </PressableHighlight>
                  ))}
                </ScrollView>
              </View>
            ) : null}
            {grouped.map(group => (
              <ListGroup key={group.key} header={showGroupHeaders ? group.label : undefined}>
                {group.agents.map((agent, index) =>
                  renderRow(agent, index === group.agents.length - 1),
                )}
              </ListGroup>
            ))}
          </>
        )}

        {rosterError !== null && agents.length > 0 ? (
          <RefreshNotice onRetry={onRetryRoster} testID="expert-sheet-refresh-failed" />
        ) : null}
      </View>
    </BottomSheet>
  );
}

function ExpertRow({
  agent,
  query,
  selected,
  activity,
  now,
  last,
  onPress,
}: {
  agent: AgentSummary;
  /** Active search text, for highlighting the matched part of the name. */
  query: string;
  selected: boolean;
  activity: ExpertActivity | undefined;
  now: number;
  last: boolean;
  onPress: () => void;
}) {
  const t = useTokens();
  const { t: strings } = useI18n();
  const tag = remoteExpertTag(agent, strings.experts.remoteTag);
  const timeLabel =
    activity && !activity.replying
      ? formatRelativeTime(activity.lastActive, now, strings.relativeTime)
      : null;
  const accessibilityLabel = [
    agent.name,
    tag,
    activity?.replying ? strings.chatHome.running : timeLabel,
    selected ? strings.chatHome.currentExpert : null,
  ]
    .filter(Boolean)
    .join(', ');

  // Highlight only a literal match; a pinyin match has no span to paint.
  const needle = query.trim();
  const matchAt = needle ? agent.name.toLowerCase().indexOf(needle.toLowerCase()) : -1;
  const name =
    matchAt >= 0 ? (
      <>
        {agent.name.slice(0, matchAt)}
        <Text style={[styles.nameMatch, { color: t.accent }]}>
          {agent.name.slice(matchAt, matchAt + needle.length)}
        </Text>
        {agent.name.slice(matchAt + needle.length)}
      </>
    ) : (
      agent.name
    );

  return (
    <View>
      <PressableHighlight
        accessibilityRole="radio"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ selected }}
        testID={`expert-option-${agent.agent_id}`}
        highlightInset="inset"
        highlightRadius={radius.field}
        style={styles.row}
        onPress={onPress}
      >
        <AgentAvatar
          name={agent.name}
          iconName={agent.icon_name}
          iconUrl={agent.icon_url}
          color={agent.color}
          size={36}
          fallbackTextSecondary={t.textSecondary}
        />
        <View style={styles.rowText}>
          <Text style={[styles.name, { color: t.textBody }]} numberOfLines={1}>
            {name}
          </Text>
          {agent.description ? (
            <Text
              style={[styles.description, { color: t.textSecondary }]}
              numberOfLines={1}
              ellipsizeMode="tail"
            >
              {agent.description}
            </Text>
          ) : null}
        </View>
        {tag ? (
          <Text style={[styles.tag, { color: t.textTertiary }]} numberOfLines={1}>
            {tag}
          </Text>
        ) : null}
        {activity?.replying ? (
          <View style={styles.running}>
            <View style={[styles.runningDot, { backgroundColor: t.success }]} />
            <Text style={[styles.runningLabel, { color: t.success }]} numberOfLines={1}>
              {strings.chatHome.running}
            </Text>
          </View>
        ) : timeLabel ? (
          <Text style={[styles.time, { color: t.textTertiary }]} numberOfLines={1}>
            {timeLabel}
          </Text>
        ) : null}
        {selected ? <Check size={20} strokeWidth={2.5} color={t.accent} /> : null}
      </PressableHighlight>
      {last ? null : (
        <View
          style={[styles.separator, { backgroundColor: t.separator, marginLeft: SEPARATOR_INSET }]}
        />
      )}
    </View>
  );
}

// Row padding + avatar + gap, so the hairline starts under the name.
const SEPARATOR_INSET = layout.screenMargin + 36 + 12;

const styles = StyleSheet.create({
  body: {
    paddingHorizontal: layout.screenMargin,
    paddingTop: 4,
    paddingBottom: 8,
    gap: 12,
  },
  empty: {
    ...typeScale.subheadline,
    textAlign: 'center',
    paddingVertical: 24,
  },
  resultCount: {
    ...typeScale.footnote,
    paddingHorizontal: 4,
  },
  recentBlock: {
    gap: 8,
  },
  recentRow: {
    gap: 8,
    paddingRight: 4,
  },
  recentChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    minHeight: layout.hitTarget,
    borderRadius: radius.card,
    ...continuousCorners,
    paddingHorizontal: 12,
    paddingVertical: 8,
    maxWidth: 220,
  },
  recentName: {
    ...typeScale.subheadline,
    fontWeight: '500',
    flexShrink: 1,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: layout.hitTarget,
    paddingHorizontal: layout.screenMargin,
    paddingVertical: 8,
  },
  rowText: {
    flex: 1,
    gap: 1,
  },
  name: {
    ...typeScale.body,
  },
  nameMatch: {
    fontWeight: '700',
  },
  description: {
    ...typeScale.footnote,
  },
  tag: {
    ...typeScale.caption1,
    flexShrink: 1,
    maxWidth: '30%',
  },
  running: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 0,
  },
  runningDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  runningLabel: {
    ...typeScale.caption1,
    fontWeight: '600',
  },
  time: {
    ...typeScale.caption1,
    flexShrink: 0,
  },
  separator: {
    height: StyleSheet.hairlineWidth,
  },
});

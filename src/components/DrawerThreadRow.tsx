import { memo, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';
import { Pin } from 'lucide-react-native';

import { ActionSheet } from '@/platform/action-sheet';
import type { DrawerTaskGroup, DrawerThread } from '@/components/AppDrawer';
import { AgentAvatar } from '@/components/AgentAvatar';
import { PressableHighlight } from '@/components/PressableHighlight';
import { TypingDots } from '@/components/TypingDots';
import { UnreadBadge } from '@/components/UnreadBadge';
import { useI18n } from '@/i18n/I18nProvider';
import { haptics } from '@/platform/haptics';
import { formatRelativeTime } from '@/utils/relative-time';
import { remoteExpertTag } from '@/utils/remote-expert';
import { continuousCorners, layout, radius, typeScale, useTokens } from '@/theme';

interface DrawerThreadRowProps {
  group: DrawerTaskGroup;
  thread: DrawerThread;
  title: string;
  /** The conversation on screen behind the drawer. */
  active?: boolean;
  /** Clock the relative time is counted from (the drawer's open time). */
  now: number;
  onOpen: () => void;
  onPin: () => void;
  /**
   * Asks for the rename prompt. The drawer owns it, so a list that refilters
   * underneath cannot take it away mid-edit.
   */
  onRename: () => void;
  onDelete: () => void;
  /** The long-press menu is about to open (the drawer drops the search keyboard). */
  onActionsOpen: () => void;
}

// A slow breathing dot for a running task (UI-thread CSS animation); under
// Reduce Motion it holds still, like TypingDots.
const pulse = {
  animationName: {
    '0%': { opacity: 1 },
    '50%': { opacity: 0.35 },
    '100%': { opacity: 1 },
  },
  animationDuration: 1600,
  animationIterationCount: 'infinite',
  animationTimingFunction: 'ease-in-out',
} as const;

/**
 * One task in the drawer's flat, cross-expert list: title and relative time
 * on the first line, the expert (small avatar + name) and live status on
 * the second. Status and unread are orthogonal — a running task can also
 * carry unread messages, so both markers show. Actions live behind a
 * long-press menu: a row this narrow cannot carry swipe action panels
 * without the title disappearing behind them.
 */
export const DrawerThreadRow = memo(function DrawerThreadRow({
  group,
  thread,
  title,
  active = false,
  now,
  onOpen,
  onPin,
  onRename,
  onDelete,
  onActionsOpen,
}: DrawerThreadRowProps) {
  const t = useTokens();
  const { t: strings } = useI18n();
  const reduceMotion = useReducedMotion();
  const [actionsOpen, setActionsOpen] = useState(false);
  const timeLabel = formatRelativeTime(thread.lastActive, now, strings.relativeTime);
  const tag = remoteExpertTag(
    { bridge: group.bridge, bridge_connection_name: group.bridgeConnectionName },
    strings.experts.remoteTag,
  );
  // The row is one accessibility element, so it says everything itself:
  // title, expert, live status, unread count and when it last moved.
  const accessibilityLabel = [
    title,
    group.name,
    tag,
    thread.activity === 'idle' ? null : strings.drawer.activity[thread.activity],
    thread.unreadCount > 0 ? strings.drawer.unreadCount(thread.unreadCount) : null,
    timeLabel,
  ]
    .filter(Boolean)
    .join(', ');

  const confirmDelete = () => {
    haptics.notify('warning');
    Alert.alert(strings.drawer.deleteThreadTitle, strings.drawer.deleteThreadMessage, [
      { text: strings.common.cancel, style: 'cancel' },
      {
        text: strings.drawer.deleteThread,
        style: 'destructive',
        onPress: () => {
          haptics.impact('medium');
          onDelete();
        },
      },
    ]);
  };

  return (
    <>
      <PressableHighlight
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityHint={strings.a11y.threadActions}
        accessibilityState={{ selected: active }}
        testID={`drawer-thread-${thread.threadId}`}
        highlightInset="flush"
        highlightRadius={radius.card}
        style={[styles.row, active ? { backgroundColor: t.overlaySubtle } : null]}
        onPress={onOpen}
        onLongPress={() => {
          haptics.selection();
          onActionsOpen();
          setActionsOpen(true);
        }}
        delayLongPress={350}
      >
        <View style={styles.titleLine}>
          {thread.pinned ? <Pin size={13} color={t.textTertiary} /> : null}
          <Text
            style={[
              styles.title,
              thread.unreadCount > 0 ? styles.titleUnread : null,
              { color: t.textBody },
            ]}
            numberOfLines={1}
            ellipsizeMode="tail"
          >
            {title}
          </Text>
          {timeLabel ? (
            <Text style={[styles.time, { color: t.textTertiary }]} numberOfLines={1}>
              {timeLabel}
            </Text>
          ) : null}
          {thread.unreadCount > 0 ? <UnreadBadge count={thread.unreadCount} /> : null}
        </View>
        <View style={styles.metaLine}>
          <AgentAvatar
            name={group.name}
            iconName={group.iconName}
            iconUrl={group.iconUrl}
            color={group.color}
            size={16}
            fallbackTextSecondary={t.textSecondary}
          />
          <Text
            style={[styles.expertName, { color: t.textSecondary }]}
            numberOfLines={1}
            ellipsizeMode="tail"
          >
            {group.name}
          </Text>
          {tag ? (
            <Text style={[styles.tag, { color: t.textTertiary }]} numberOfLines={1}>
              {tag}
            </Text>
          ) : null}
          {thread.activity === 'replying' ? (
            <View testID={`drawer-thread-replying-${thread.threadId}`} style={styles.status}>
              <Animated.View
                style={[
                  styles.runningDot,
                  { backgroundColor: t.success },
                  reduceMotion ? null : pulse,
                ]}
              />
              <Text style={[styles.runningLabel, { color: t.success }]} numberOfLines={1}>
                {strings.drawer.running}
              </Text>
              <TypingDots compact color={t.success} />
            </View>
          ) : null}
          {thread.activity === 'needsAnswer' ? (
            <View
              testID={`drawer-thread-needs-answer-${thread.threadId}`}
              style={[styles.status, styles.needsAnswer, { backgroundColor: t.accentSoft }]}
            >
              <Text
                style={[styles.needsAnswerLabel, { color: t.accent }]}
                numberOfLines={1}
                maxFontSizeMultiplier={1.3}
              >
                {strings.drawer.activity.needsAnswer}
              </Text>
            </View>
          ) : null}
        </View>
      </PressableHighlight>

      <ActionSheet
        visible={actionsOpen}
        title={title}
        items={[
          {
            label: thread.pinned ? strings.drawer.unpin : strings.drawer.pin,
            onPress: () => {
              haptics.selection();
              onPin();
            },
          },
          {
            label: strings.drawer.rename,
            // Deferred like delete: the prompt must not race the sheet out.
            onPress: () => {
              setTimeout(onRename, 0);
            },
          },
          {
            label: strings.drawer.deleteThread,
            destructive: true,
            // Defer past the sheet dismissal so the confirmation is not dropped.
            onPress: () => {
              setTimeout(confirmDelete, 0);
            },
          },
        ]}
        cancelLabel={strings.common.cancel}
        dismissLabel={strings.a11y.closeSheet}
        onClose={() => setActionsOpen(false)}
        testID="thread-actions"
      />
    </>
  );
});

const styles = StyleSheet.create({
  row: {
    minHeight: layout.hitTarget,
    justifyContent: 'center',
    gap: 3,
    paddingHorizontal: 12,
    paddingVertical: 8,
    // The long press highlights the whole row; rounded like the nav rows
    // above it, otherwise the fill reads as a hard-cut band.
    borderRadius: radius.card,
    ...continuousCorners,
  },
  titleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  title: {
    ...typeScale.subheadline,
    flex: 1,
  },
  titleUnread: {
    fontWeight: '600',
  },
  time: {
    ...typeScale.caption1,
    flexShrink: 0,
  },
  metaLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  expertName: {
    ...typeScale.caption1,
    flexShrink: 1,
  },
  tag: {
    ...typeScale.caption1,
    flexShrink: 1,
    maxWidth: '40%',
  },
  // Status markers keep their size; the expert name gives way first.
  status: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 0,
    marginLeft: 'auto',
    paddingLeft: 8,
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
  // Soft capsule, so it never reads as the solid unread count above it.
  needsAnswer: {
    minHeight: 18,
    borderRadius: 9,
    ...continuousCorners,
    justifyContent: 'center',
    paddingHorizontal: 7,
  },
  needsAnswerLabel: {
    ...typeScale.caption2,
    fontWeight: '600',
  },
});

import { useRef, useState } from 'react';
import { type GestureResponderEvent, StyleSheet, View } from 'react-native';

import { colors } from './theme';

type Props = {
  value: number; // 0 to 1
  label: string;
  onChange?: (value: number) => void;
  onCommit: (value: number) => void;
};

const THUMB = 14;

export function Slider({ value, label, onChange, onCommit }: Props) {
  const [width, setWidth] = useState(0);
  const [dragging, setDragging] = useState<number | null>(null);
  const start = useRef({ pageX: 0, value: 0 });
  const shown = dragging ?? value;
  const travel = Math.max(1, width - THUMB);
  const clamp = (n: number) => Math.min(1, Math.max(0, n));

  const move = (event: GestureResponderEvent) => {
    const next = clamp(start.current.value + (event.nativeEvent.pageX - start.current.pageX) / travel);
    setDragging(next);
    onChange?.(next);
    return next;
  };

  return (
    <View
      style={styles.area}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      onStartShouldSetResponder={() => width > 0}
      onMoveShouldSetResponder={() => width > 0}
      onResponderTerminationRequest={() => false}
      onResponderGrant={(event) => {
        const { pageX, locationX } = event.nativeEvent;
        start.current = { pageX, value: clamp((locationX - THUMB / 2) / travel) };
        move(event);
      }}
      onResponderMove={move}
      onResponderRelease={(event) => {
        onCommit(move(event));
        setDragging(null);
      }}
      onResponderTerminate={() => setDragging(null)}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(shown * 100) }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={({ nativeEvent }) =>
        onCommit(clamp(value + (nativeEvent.actionName === 'increment' ? 0.1 : -0.1)))
      }
    >
      {/* Touches must land on the area itself so locationX is measured from its edge. */}
      <View pointerEvents="none" style={styles.track}>
        <View style={[styles.fill, { width: shown * travel + THUMB / 2 }]} />
      </View>
      <View pointerEvents="none" style={[styles.thumb, { left: shown * travel }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  area: { flex: 1, height: 36, justifyContent: 'center' },
  track: { height: 4, borderRadius: 2, backgroundColor: colors.muted, overflow: 'hidden' },
  fill: { height: 4, backgroundColor: colors.primary },
  thumb: { position: 'absolute', width: THUMB, height: THUMB, borderRadius: THUMB / 2, backgroundColor: colors.primary },
});

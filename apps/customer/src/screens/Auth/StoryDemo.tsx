import React, { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

export const storyColors = {
  espresso: '#24110C',
  brown: '#3D2118',
  coffee: '#89543A',
  gold: '#E7BB68',
  soft: '#F5D79A',
  ivory: '#FAF8F4',
  white: '#FFFFFF',
  tint: 'rgba(36,17,12,0.74)',
  card: 'rgba(250,248,244,0.97)',
  track: 'rgba(255,255,255,0.40)',
  outline: 'rgba(231,187,104,0.54)'
};
const c = storyColors;

type Props = {
  cue: number;
  motion: boolean;
  feedback: () => void;
};

// This demo owns only its visual state. It has no access to salon or customer data.
function Pulse({ motion, children }: { motion: boolean; children: React.ReactNode }) {
  const scale = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!motion) {
      scale.setValue(1);
      return;
    }
    const animation = Animated.timing(scale, {
      toValue: 2,
      duration: 410,
      useNativeDriver: true,
      isInteraction: false
    });
    animation.start();
    return () => animation.stop();
  }, [motion, scale]);
  return (
    <Animated.View
      style={{
        transform: [
          { scale: scale.interpolate({ inputRange: [1, 1.35, 2], outputRange: [1, 1.045, 1] }) }
        ]
      }}
    >
      {children}
    </Animated.View>
  );
}

const places = ['2 customers ahead', '1 customer ahead', "You're next!"];
const waiting = ['15 min', '7 min', 'Ready'];
export function QueueDemo({ cue, motion, feedback }: Props) {
  const [manual, setManual] = useState<number>();
  const position = manual ?? cue;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Example queue ticket 12. ${places[position]}. ${waiting[position]}`}
      accessibilityHint="Tap to advance the example"
      onPress={() => {
        setManual((position + 1) % 3);
        feedback();
      }}
      style={({ pressed }) => [s.card, { opacity: pressed ? 0.88 : 1 }]}
    >
      <View style={s.row}>
        <View style={s.labelRow}>
          <Ionicons name="ticket-outline" size={17} color={c.coffee} />
          <Text style={s.eyebrow}>MY QUEUE</Text>
        </View>
        <Text style={s.demo}>DEMO</Text>
      </View>
      <View style={[s.row, { marginTop: 8 }]}>
        <Text style={s.cardTitle}>Ticket #12</Text>
        <View style={s.labelRow}>
          <Ionicons name="time-outline" size={15} color={c.coffee} />
          <Text style={s.detail}>{waiting[position]}</Text>
        </View>
      </View>
      <View style={s.rule} />
      <View style={s.row}>
        <Pulse key={position} motion={motion}>
          <View style={[s.status, position === 2 && { backgroundColor: c.gold }]}>
            <Ionicons
              name={position === 2 ? 'checkmark-circle' : 'people'}
              color={c.brown}
              size={16}
            />
            <Text style={s.detail}>{places[position]}</Text>
          </View>
        </Pulse>
        <Ionicons name={position === 2 ? 'refresh' : 'arrow-forward'} color={c.coffee} size={18} />
      </View>
    </Pressable>
  );
}

const slots = ['10:00 AM', '11:00 AM', '02:00 PM', '04:00 PM'];
export function AppointmentDemo({ cue, motion, feedback }: Props) {
  const [choice, setChoice] = useState<number>();
  const { width, fontScale } = useWindowDimensions();
  const selected = choice ?? (cue ? 1 : -1);
  return (
    <View style={s.card}>
      <View style={s.row}>
        <View style={s.labelRow}>
          <Ionicons name="calendar-outline" size={18} color={c.coffee} />
          <Text style={[s.detail, { fontSize: 15 }]}>Select your time</Text>
        </View>
        <Text style={s.demo}>DEMO</Text>
      </View>
      <View style={s.slots}>
        {slots.map((slot, i) => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={'Example time ' + slot}
            accessibilityState={{ selected: selected === i }}
            key={slot}
            style={({ pressed }) => [
              s.slot,
              (width < 374 || fontScale > 1.12) && { flexBasis: '43%' },
              { backgroundColor: selected === i ? c.gold : c.white, opacity: pressed ? 0.75 : 1 }
            ]}
            onPress={() => {
              setChoice(i);
              feedback();
            }}
          >
            <Text style={s.time}>{slot}</Text>
          </Pressable>
        ))}
      </View>
      <View accessibilityLiveRegion="polite" style={s.labelRow}>
        {selected >= 0 && (
          <Pulse key={selected} motion={motion}>
            <Ionicons size={18} color={c.coffee} name="checkmark-circle" />
          </Pulse>
        )}
        <Text style={s.detail}>
          {selected >= 0 ? 'Appointment confirmed · Demo' : 'Try a time slot'}
        </Text>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  card: {
    borderRadius: 20,
    backgroundColor: c.card,
    alignSelf: 'flex-start',
    width: '100%',
    maxWidth: 352,
    paddingHorizontal: 15,
    paddingVertical: 12
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    flexWrap: 'wrap'
  },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
  eyebrow: { fontWeight: '800', fontSize: 11, letterSpacing: 1, color: c.coffee, flexShrink: 1 },
  demo: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
    color: c.ivory,
    backgroundColor: c.brown,
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 7,
    overflow: 'hidden'
  },
  cardTitle: { fontWeight: '800', fontSize: 21, color: c.espresso, flexShrink: 1 },
  detail: { fontWeight: '600', fontSize: 13, color: c.brown, flexShrink: 1 },
  rule: { marginVertical: 9, height: 1, backgroundColor: c.outline },
  status: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 18,
    paddingVertical: 6,
    paddingHorizontal: 9,
    backgroundColor: c.soft,
    maxWidth: '100%'
  },
  slots: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginVertical: 9 },
  slot: {
    flexGrow: 1,
    flexBasis: 66,
    minHeight: 48,
    borderColor: c.outline,
    borderWidth: 1,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 5,
    paddingHorizontal: 4
  },
  time: { fontSize: 12, fontWeight: '700', color: c.brown, textAlign: 'center' }
});

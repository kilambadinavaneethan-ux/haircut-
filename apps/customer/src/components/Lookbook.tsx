import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Image,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Asset } from 'expo-asset';
import * as Sharing from 'expo-sharing';
import { AppText, usePreferences, useResponsiveLayout, useTheme } from '@quickcut/ui';
import { customerSupabaseStorage as storage } from '../services/supabaseStorage';
import { looks, matchLook, parseSaved, type Look } from '../utils/lookbook';
import type { ShopWithQueueInfo } from '../utils/geo';
import { photos } from './Editorial';
import { useTrimlyAnimationsOptional } from './animations/AnimationProvider';

type Props = {
  customerId: string;
  shops: ShopWithQueueInfo[];
  onSelectSalon: (shop: ShopWithQueueInfo) => void;
};
export function Lookbook(props: Props) {
  return <Gallery key={props.customerId} {...props} />;
}
function Gallery({ customerId, shops, onSelectSalon }: Props) {
  const key = 'trimly:style-saves:v1:' + customerId;
  const [saved, setSaved] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [open, setOpen] = useState(false);
  const [onlySaved, setOnlySaved] = useState(false);
  const [item, show] = useState<Look>();
  const [notice, setNotice] = useState('');
  const { gutter, contentWidth, columns } = useResponsiveLayout();
  const previewSize = Math.min(176, Math.max(96, Math.round(contentWidth * 0.4)));
  const { colors, mode } = useTheme();
  const ta = usePreferences().display.language === 'ta';
  const motion = useTrimlyAnimationsOptional()?.animationsActive;
  const title = (l: Look) => (ta ? l.ta : l.en);
  const heading = ta ? 'சிகை அலங்கார யோசனைகள்' : 'Hair inspiration';
  const close = ta ? 'மூடு' : 'Close';
  const back = () => {
    if (item) show(undefined);
    else setOpen(false);
    setNotice('');
  };
  const entries = onlySaved ? looks.filter(l => saved.includes(l.id)) : looks;
  const n = columns(138, 12, 4);
  const matches = useMemo(
    () =>
      item
        ? shops.flatMap(shop => {
            const service = matchLook(item, shop.serviceNames);
            return service ? [{ shop, service }] : [];
          })
        : [],
    [shops, item]
  );
  useEffect(() => {
    let active = true;
    Promise.resolve()
      .then(() => storage.getItem(key))
      .then(s => {
        if (active) {
          setSaved(parseSaved(s));
          setReady(true);
        }
      })
      .catch(() => {
        if (active) setNotice(ta ? 'சேமிப்பை அணுக முடியவில்லை' : 'Saved looks are unavailable.');
      });
    return () => {
      active = false;
    };
  }, [key, ta]);
  async function action(look: Look, share: boolean) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setNotice('');
    try {
      if (share) {
        if (!(await Sharing.isAvailableAsync())) throw Error();
        const asset = await Asset.fromModule(photos[look.id]).downloadAsync();
        if (!asset.localUri) throw Error();
        await Sharing.shareAsync(asset.localUri, {
          mimeType: 'image/webp',
          dialogTitle: title(look)
        });
      } else {
        const next = saved.includes(look.id)
          ? saved.filter(x => x !== look.id)
          : [...saved, look.id];
        await storage.setItem(key, JSON.stringify(next));
        setSaved(next);
      }
    } catch {
      setNotice(
        ta
          ? 'மீண்டும் முயற்சிக்கவும்'
          : share
            ? 'Sharing is unavailable on this device.'
            : 'Could not save. Try again.'
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const button = (
    label: string,
    fn: () => void,
    active = false,
    disabled = false,
    icon?: React.ComponentProps<typeof Ionicons>['name']
  ) => (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={fn}
      style={({ pressed }) => [
        s.control,
        icon ? s.controlWithIcon : undefined,
        {
          opacity: pressed || disabled ? 0.6 : 1,
          backgroundColor: active ? colors.ink : colors.surfaceMuted
        }
      ]}
    >
      {icon ? (
        <Ionicons name={icon} size={16} color={active ? colors.onInk : colors.text} />
      ) : null}
      <AppText weight="600" variant="caption" color={active ? 'onInk' : 'primary'}>
        {label}
      </AppText>
    </Pressable>
  );
  function tile(l: Look, ratio: number, mini = false) {
    return (
      <Pressable
        key={l.id}
        accessibilityRole="button"
        accessibilityLabel={title(l)}
        onPress={() => {
          setOpen(true);
          show(l);
        }}
        style={({ pressed }) => [
          { gap: 7, minWidth: 0, opacity: pressed ? 0.8 : 1 },
          mini ? { width: previewSize } : { width: '100%' }
        ]}
      >
        <View style={[s.photoFrame, { aspectRatio: ratio, backgroundColor: colors.surfaceMuted }]}>
          {/* Set explicit bounds so a bundled image's intrinsic size cannot expand the tile. */}
          <Image
            source={photos[l.id]}
            fadeDuration={motion ? 180 : 0}
            resizeMode="cover"
            style={s.photo}
          />
          {saved.includes(l.id) && (
            <View style={[s.bookmark, { backgroundColor: colors.ink }]}>
              <Ionicons
                name="bookmark"
                color={mode === 'dark' ? colors.onInk : colors.accent}
                size={16}
              />
            </View>
          )}
        </View>
        <AppText variant="caption" weight="600" numberOfLines={2}>
          {title(l)}
        </AppText>
      </Pressable>
    );
  }
  return (
    <View style={{ gap: 10, marginVertical: 10 }}>
      <View style={[s.row, { paddingHorizontal: gutter }]}>
        <View style={{ flex: 1 }}>
          <AppText variant="heading" weight="700">
            {heading}
          </AppText>
        </View>
        {button(ta ? 'அனைத்தும்' : 'See all', () => {
          setOnlySaved(false);
          setOpen(true);
        })}
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 12, paddingHorizontal: gutter }}
      >
        {looks.slice(0, 5).map(l => tile(l, 1, true))}
      </ScrollView>
      <Modal visible={open} onRequestClose={back} animationType={motion ? 'fade' : 'none'}>
        {open && (
          <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
            <View style={[s.row, { paddingHorizontal: gutter, paddingVertical: 8 }]}>
              <Pressable
                accessibilityLabel={item ? (ta ? 'பின்' : 'Back') : close}
                accessibilityRole="button"
                onPress={back}
                style={s.control}
              >
                <Ionicons name={item ? 'arrow-back' : 'close'} color={colors.text} size={24} />
              </Pressable>
              <View style={{ flex: 1 }}>
                <AppText variant="heading">{item ? title(item) : heading}</AppText>
              </View>
              {item &&
                button(close, () => {
                  show(undefined);
                  setOpen(false);
                  setNotice('');
                })}
            </View>
            <ScrollView
              key={item?.id ?? 'gallery'}
              contentContainerStyle={{ gap: 14, paddingHorizontal: gutter, paddingBottom: 32 }}
            >
              {notice ? <AppText accessibilityLiveRegion="polite">{notice}</AppText> : null}
              {item ? (
                <>
                  <ZoomPhoto look={item} label={title(item)} ta={ta} />
                  <View style={s.row}>
                    {button(
                      saved.includes(item.id)
                        ? ta
                          ? 'சேமித்தது'
                          : 'Saved'
                        : ta
                          ? 'சேமி'
                          : 'Save look',
                      () => void action(item, false),
                      true,
                      busy || !ready,
                      saved.includes(item.id) ? 'checkmark' : undefined
                    )}
                    {button(
                      ta ? 'பகிர்' : 'Share photo',
                      () => void action(item, true),
                      false,
                      busy
                    )}
                  </View>
                  <AppText variant="caption" color="secondary">
                    {ta
                      ? 'இந்தப் படத்தை உங்கள் ஸ்டைலிஸ்டிடம் காட்டுங்கள்.'
                      : 'Show this reference to your stylist. Editorial image, independent of salon listings.'}
                  </AppText>
                  {matches.length > 0 && (
                    <AppText variant="heading">
                      {ta ? 'பொருந்தும் சேவைகள்' : 'Salons listing this service'}
                    </AppText>
                  )}
                  {matches.map(({ shop, service }) => (
                    <Pressable
                      key={shop.id}
                      accessibilityRole="button"
                      style={[
                        s.control,
                        { alignItems: 'flex-start', padding: 16, backgroundColor: colors.surface }
                      ]}
                      onPress={() => {
                        show(undefined);
                        setOpen(false);
                        onSelectSalon(shop);
                      }}
                    >
                      <AppText weight="700">{shop.name}</AppText>
                      <AppText variant="caption" color="secondary">
                        {service}
                      </AppText>
                    </Pressable>
                  ))}
                </>
              ) : (
                <>
                  <View style={s.row}>
                    {button(ta ? 'அனைத்தும்' : 'All looks', () => setOnlySaved(false), !onlySaved)}
                    {button(
                      (ta ? 'சேமித்தவை' : 'Saved') + ' · ' + saved.length,
                      () => setOnlySaved(true),
                      onlySaved
                    )}
                  </View>
                  {!entries.length && (
                    <AppText>
                      {ta
                        ? 'பிடித்த படங்களை இங்கு சேமிக்கலாம்.'
                        : 'Save a look to keep it here on this device.'}
                    </AppText>
                  )}
                  <View style={{ flexDirection: 'row', gap: 12 }}>
                    {Array.from({ length: n }, (_, i) => (
                      <View key={i} style={{ flex: 1, minWidth: 0, gap: 18 }}>
                        {entries
                          .filter((_, j) => j % n === i)
                          .map((l, k) => tile(l, (i + k) % 2 ? 0.97 : 0.81))}
                      </View>
                    ))}
                  </View>
                  <AppText variant="caption" color="secondary">
                    {ta ? 'இந்தச் சாதனத்தில் மட்டும் சேமிக்கப்படும்.' : 'Saved on this device only.'}
                  </AppText>
                </>
              )}
            </ScrollView>
          </SafeAreaView>
        )}
      </Modal>
    </View>
  );
}
function ZoomPhoto({ look, label, ta }: { look: Look; label: string; ta: boolean }) {
  const { width, height } = useWindowDimensions();
  const [zoom, set] = useState(false);
  const pan = useRef(new Animated.ValueXY()).current;
  const origin = useRef({ x: 0, y: 0 }),
    point = useRef({ x: 0, y: 0 });
  const size = Math.min(width - 48, height * 0.66);
  const responder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_, g) => zoom && Math.abs(g.dx) + Math.abs(g.dy) > 4,
        onPanResponderGrant: () => {
          origin.current = point.current;
        },
        onPanResponderMove: (_, g) => {
          const bound = (x: number) => Math.min(size / 2, Math.max(-size / 2, x));
          point.current = { x: bound(origin.current.x + g.dx), y: bound(origin.current.y + g.dy) };
          pan.setValue(point.current);
        }
      }),
    [zoom, size, pan]
  );
  return (
    <View
      {...responder.panHandlers}
      style={{
        width: size,
        height: size,
        overflow: 'hidden',
        alignSelf: 'center',
        borderRadius: 20
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          label + (ta ? (zoom ? ' சுருக்கு' : ' பெரிதாக்கு') : zoom ? ' • Zoom out' : ' • Zoom in')
        }
        onPress={() => {
          point.current = { x: 0, y: 0 };
          pan.setValue(point.current);
          set(!zoom);
        }}
      >
        <Animated.Image
          source={photos[look.id]}
          resizeMode="cover"
          style={{
            width: size,
            height: size,
            transform: [...pan.getTranslateTransform(), { scale: zoom ? 2 : 1 }]
          }}
        />
        <View style={s.zoom}>
          <Ionicons name={zoom ? 'contract' : 'expand'} size={20} color="white" />
        </View>
      </Pressable>
    </View>
  );
}
const s = StyleSheet.create({
  photoFrame: { width: '100%', borderRadius: 18, overflow: 'hidden', position: 'relative' },
  photo: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    width: '100%',
    height: '100%'
  },
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  control: {
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderRadius: 16
  },
  controlWithIcon: {
    flexDirection: 'row',
    gap: 6
  },
  bookmark: {
    position: 'absolute',
    right: 10,
    top: 10,
    padding: 6,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center'
  },
  zoom: {
    position: 'absolute',
    bottom: 12,
    right: 12,
    borderRadius: 24,
    padding: 14,
    backgroundColor: '#241B17C9'
  }
});

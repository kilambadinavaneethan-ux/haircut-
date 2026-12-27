import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  useWindowDimensions,
  View
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText } from './AppText';

export interface FullscreenImageViewerProps {
  visible: boolean;
  uri: string | null;
  title?: string;
  onClose: () => void;
}

/**
 * Single-image full-screen viewer with double-tap zoom and native pinch-to-zoom.
 * Designed strictly for inspecting one approved shop cover photo or logo preview.
 */
export function FullscreenImageViewer({
  visible,
  uri,
  title,
  onClose
}: FullscreenImageViewerProps) {
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const baseWidth = Math.max(240, Math.min(windowWidth - 24, 560));
  const baseHeight = Math.max(240, Math.min(windowHeight - 180, 560));
  const zoomedWidth = Math.max(baseWidth * 1.6, 560);
  const zoomedHeight = Math.max(baseHeight * 1.4, 480);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const lastTapRef = useRef(0);

  useEffect(() => {
    if (visible) {
      setLoading(Boolean(uri));
      setFailed(false);
      setZoomed(false);
    }
  }, [uri, visible]);

  const handleTap = () => {
    const now = Date.now();
    if (now - lastTapRef.current < 280) {
      setZoomed(prev => !prev);
    }
    lastTapRef.current = now;
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <SafeAreaView style={styles.backdrop}>
        <View style={styles.header}>
          <AppText
            variant="subheading"
            weight="700"
            numberOfLines={1}
            style={{ color: '#FFFFFF', flex: 1 }}
          >
            {title || 'Shop Photo'}
          </AppText>
          <TouchableOpacity
            onPress={() => setZoomed(prev => !prev)}
            style={styles.iconBtn}
            accessibilityRole="button"
            accessibilityLabel={zoomed ? 'Reset zoom' : 'Zoom in'}
          >
            <Ionicons
              name={zoomed ? 'contract-outline' : 'expand-outline'}
              size={20}
              color="#FFFFFF"
            />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={onClose}
            style={styles.iconBtn}
            accessibilityRole="button"
            accessibilityLabel="Close image viewer"
          >
            <Ionicons name="close" size={22} color="#FFFFFF" />
          </TouchableOpacity>
        </View>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          maximumZoomScale={Platform.OS === 'ios' ? 3 : 1}
          minimumZoomScale={1}
          centerContent
          bouncesZoom
          horizontal={zoomed}
        >
          {uri && !failed ? (
            <TouchableOpacity activeOpacity={1} onPress={handleTap} style={styles.imageTapWrap}>
              <Image
                source={{ uri }}
                style={
                  zoomed
                    ? { width: zoomedWidth, height: zoomedHeight }
                    : { width: baseWidth, height: baseHeight }
                }
                resizeMode="contain"
                onLoadEnd={() => setLoading(false)}
                onError={() => {
                  setLoading(false);
                  setFailed(true);
                }}
              />
            </TouchableOpacity>
          ) : (
            <View style={styles.errorBox}>
              <Ionicons name="image-outline" size={44} color="#C9A968" />
              <AppText variant="body" weight="600" style={{ color: '#FAF8F3' }}>
                Unable to load image
              </AppText>
            </View>
          )}
        </ScrollView>

        {loading && uri && !failed ? (
          <View pointerEvents="none" style={styles.loadingOverlay}>
            <ActivityIndicator size="large" color="#C9A968" />
          </View>
        ) : null}

        <View style={styles.hintBar}>
          <AppText variant="micro" style={{ color: 'rgba(255,255,255,0.72)' }}>
            Double-tap to {zoomed ? 'reset' : 'zoom'}
          </AppText>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(18, 9, 6, 0.96)'
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center'
  },
  scroll: {
    flex: 1
  },
  scrollContent: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  imageTapWrap: {
    width: '100%',
    minHeight: 320,
    alignItems: 'center',
    justifyContent: 'center'
  },
  loadingOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center'
  },
  errorBox: {
    alignItems: 'center',
    gap: 10
  },
  hintBar: {
    alignItems: 'center',
    paddingVertical: 10
  }
});

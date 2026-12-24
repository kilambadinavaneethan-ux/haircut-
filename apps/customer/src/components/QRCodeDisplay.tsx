import React, { useMemo } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { toQR } from 'toqr';
import { AppText, lightTheme, useTheme } from '@quickcut/ui';
import { TrimlyLoader } from './loading';

interface QRCodeDisplayProps {
  value: string;
  size?: number;
  label?: string;
}

/**
 * Generates a 1-bit monochrome BMP data URI using pure-JS `toqr`
 * so React Native Image renders a scannable black-on-white QR code offline.
 */
function buildQRBitmapDataUri(value: string): string | null {
  try {
    if (!value) return null;
    const qr = toQR(value);
    const matrixSize = Math.round(Math.sqrt(qr.length));
    const border = 4;
    const totalSize = matrixSize + border * 2;
    const rowBytes = Math.ceil(totalSize / 32) * 4;
    const imageSize = rowBytes * totalSize;
    const fileSize = 54 + 8 + imageSize;

    const buf = new Uint8Array(fileSize);
    const view = new DataView(buf.buffer);

    // BMP Header (14 bytes)
    buf[0] = 0x42; // 'B'
    buf[1] = 0x4d; // 'M'
    view.setUint32(2, fileSize, true);
    view.setUint32(10, 62, true); // Offset to pixel array (54 + 8)

    // DIB Header (BITMAPINFOHEADER - 40 bytes)
    view.setUint32(14, 40, true);
    view.setInt32(18, totalSize, true); // Width
    view.setInt32(22, -totalSize, true); // Top-down height
    view.setUint16(26, 1, true); // 1 plane
    view.setUint16(28, 1, true); // 1-bit monochrome
    view.setUint32(30, 0, true); // BI_RGB (uncompressed)
    view.setUint32(34, imageSize, true);
    view.setInt32(38, 2835, true); // 72 DPI
    view.setInt32(42, 2835, true);
    view.setUint32(46, 2, true); // 2 colors
    view.setUint32(50, 2, true);

    // Color table (8 bytes): 0 = Black [0,0,0,0], 1 = White [255,255,255,0]
    buf[54] = 0;
    buf[55] = 0;
    buf[56] = 0;
    buf[57] = 0;
    buf[58] = 255;
    buf[59] = 255;
    buf[60] = 255;
    buf[61] = 0;

    // Pixel array
    for (let y = 0; y < totalSize; y++) {
      const rowOffset = 62 + y * rowBytes;
      for (let x = 0; x < totalSize; x++) {
        const qx = x - border;
        const qy = y - border;
        const isBlack =
          qx >= 0 && qx < matrixSize && qy >= 0 && qy < matrixSize
            ? qr[qy * matrixSize + qx] === 1
            : false;

        if (!isBlack) {
          const byteIdx = rowOffset + (x >> 3);
          const bitIdx = 7 - (x & 7);
          buf[byteIdx] |= 1 << bitIdx;
        }
      }
    }

    let binary = '';
    const len = buf.byteLength;
    for (let i = 0; i < len; i++) {
      binary += String.fromCharCode(buf[i]);
    }

    const b64 =
      typeof btoa !== 'undefined'
        ? btoa(binary)
        : typeof Buffer !== 'undefined'
          ? Buffer.from(binary, 'binary').toString('base64')
          : '';

    return `data:image/bmp;base64,${b64}`;
  } catch (e) {
    console.warn('Could not generate QR code BMP:', e);
    return null;
  }
}

export const QRCodeDisplay = React.memo(function QRCodeDisplay({
  value,
  size = 180,
  label = 'Scan at shop'
}: QRCodeDisplayProps) {
  const theme = useTheme();
  const imageUri = useMemo(() => buildQRBitmapDataUri(value), [value]);
  const imageSource = useMemo(() => (imageUri ? { uri: imageUri } : null), [imageUri]);

  const bracketColor = { borderColor: theme.colors.accent };

  return (
    <View
      style={[
        styles.outerFrame,
        {
          backgroundColor: theme.colors.ink,
          borderColor: theme.colors.accent,
          borderRadius: theme.radius.lg,
          padding: theme.spacing.md
        },
        theme.shadows.md
      ]}
    >
      <View
        style={[
          styles.cornerBracket,
          styles.cornerTL,
          bracketColor,
          { borderTopLeftRadius: theme.radius.md }
        ]}
      />
      <View
        style={[
          styles.cornerBracket,
          styles.cornerTR,
          bracketColor,
          { borderTopRightRadius: theme.radius.md }
        ]}
      />
      <View
        style={[
          styles.cornerBracket,
          styles.cornerBL,
          bracketColor,
          { borderBottomLeftRadius: theme.radius.md }
        ]}
      />
      <View
        style={[
          styles.cornerBracket,
          styles.cornerBR,
          bracketColor,
          { borderBottomRightRadius: theme.radius.md }
        ]}
      />

      <View
        style={[
          styles.qrSurface,
          {
            backgroundColor: lightTheme.colors.surface,
            borderRadius: theme.radius.md,
            padding: theme.spacing.md
          }
        ]}
      >
        {!imageSource ? (
          <View style={[styles.loadingBox, { width: size, height: size }]}>
            <TrimlyLoader
              type="inline"
              context="queue"
              size={28}
              showMessage={false}
              colorOverride={theme.colors.accent}
            />
          </View>
        ) : (
          <Image
            source={imageSource}
            style={{ width: size, height: size }}
            resizeMode="contain"
            fadeDuration={0}
          />
        )}
      </View>

      <View style={[styles.labelRow, { marginTop: theme.spacing.sm }]}>
        <Ionicons
          name="scan-outline"
          size={14}
          color={theme.colors.accent}
          style={{ marginRight: theme.spacing.xs }}
        />
        <AppText variant="caption" color="accent" weight="700" style={styles.labelText}>
          {label}
        </AppText>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  outerFrame: {
    maxWidth: '100%',
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative'
  },
  qrSurface: {
    alignItems: 'center',
    justifyContent: 'center'
  },
  loadingBox: {
    alignItems: 'center',
    justifyContent: 'center'
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center'
  },
  labelText: { flexShrink: 1, textAlign: 'center', letterSpacing: 0.6, textTransform: 'uppercase' },
  cornerBracket: {
    position: 'absolute',
    width: 12,
    height: 12
  },
  cornerTL: {
    top: -2,
    left: -2,
    borderTopWidth: 3,
    borderLeftWidth: 3
  },
  cornerTR: {
    top: -2,
    right: -2,
    borderTopWidth: 3,
    borderRightWidth: 3
  },
  cornerBL: {
    bottom: -2,
    left: -2,
    borderBottomWidth: 3,
    borderLeftWidth: 3
  },
  cornerBR: {
    bottom: -2,
    right: -2,
    borderBottomWidth: 3,
    borderRightWidth: 3
  }
});

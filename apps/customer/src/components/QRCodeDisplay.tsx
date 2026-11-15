import React, { useMemo } from 'react';
import { View, Image, Text, StyleSheet, ActivityIndicator } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { toQR } from 'toqr';
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from '@quickcut/shared';

interface QRCodeDisplayProps {
  value: string;
  size?: number;
  label?: string;
}

/**
 * High-performance, offline pure-JS QR code renderer for React Native.
 * Encodes payload into a crisp 1-bit monochrome bitmap data URI
 * encased in a premium QuickCut branded frame.
 */
export function QRCodeDisplay({ value, size = 180, label = 'Scan at shop' }: QRCodeDisplayProps) {
  const imageUri = useMemo(() => {
    try {
      if (!value) return null;
      const qr = toQR(value);
      const matrixSize = Math.round(Math.sqrt(qr.length));
      const border = 3;
      const totalSize = matrixSize + border * 2;
      const rowBytes = Math.ceil(totalSize / 32) * 4;
      const imageSize = rowBytes * totalSize;
      const fileSize = 54 + 8 + imageSize;

      const buf = new Uint8Array(fileSize);
      const view = new DataView(buf.buffer);

      // BMP Header (14 bytes)
      buf[0] = 0x42; // 'B'
      buf[1] = 0x4D; // 'M'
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
      buf[54] = 0; buf[55] = 0; buf[56] = 0; buf[57] = 0;
      buf[58] = 255; buf[59] = 255; buf[60] = 255; buf[61] = 0;

      // Pixel array
      for (let y = 0; y < totalSize; y++) {
        const rowOffset = 62 + y * rowBytes;
        for (let x = 0; x < totalSize; x++) {
          const qx = x - border;
          const qy = y - border;
          const isBlack = (qx >= 0 && qx < matrixSize && qy >= 0 && qy < matrixSize)
            ? (qr[qy * matrixSize + qx] === 1)
            : false;

          if (!isBlack) {
            // Set bit to 1 for white pixel
            const byteIdx = rowOffset + (x >> 3);
            const bitIdx = 7 - (x & 7);
            buf[byteIdx] |= (1 << bitIdx);
          }
        }
      }

      // Convert buffer to Base64
      let binary = '';
      const len = buf.byteLength;
      for (let i = 0; i < len; i++) {
        binary += String.fromCharCode(buf[i]);
      }

      const b64 = typeof btoa !== 'undefined'
        ? btoa(binary)
        : (typeof Buffer !== 'undefined' ? Buffer.from(binary, 'binary').toString('base64') : '');

      return `data:image/bmp;base64,${b64}`;
    } catch (e) {
      console.warn('Could not generate QR code BMP:', e);
      return null;
    }
  }, [value]);

  return (
    <View style={styles.outerFrame}>
      {/* Corner Accents */}
      <View style={[styles.cornerBracket, styles.cornerTL]} />
      <View style={[styles.cornerBracket, styles.cornerTR]} />
      <View style={[styles.cornerBracket, styles.cornerBL]} />
      <View style={[styles.cornerBracket, styles.cornerBR]} />

      <View style={styles.qrWhiteSurface}>
        {!imageUri ? (
          <View style={[styles.loadingBox, { width: size, height: size }]}>
            <ActivityIndicator color={COLORS.brand.gold} />
          </View>
        ) : (
          <Image
            source={{ uri: imageUri }}
            style={{ width: size, height: size }}
            resizeMode="contain"
          />
        )}
      </View>

      <View style={styles.labelRow}>
        <Ionicons name="scan-outline" size={14} color={COLORS.brand.gold} style={styles.labelIcon} />
        <Text style={styles.labelText}>{label}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  outerFrame: {
    backgroundColor: COLORS.dark.bg.secondary,
    borderWidth: 1.5,
    borderColor: COLORS.brand.gold,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative'
  },
  qrWhiteSurface: {
    backgroundColor: '#FFFFFF',
    borderRadius: RADIUS.md,
    padding: SPACING.sm,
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
    justifyContent: 'center',
    marginTop: SPACING.sm
  },
  labelIcon: {
    marginRight: SPACING.xs
  },
  labelText: {
    fontSize: TYPOGRAPHY.caption.fontSize,
    fontWeight: '600',
    color: COLORS.brand.gold,
    letterSpacing: 0.5,
    textTransform: 'uppercase'
  },
  cornerBracket: {
    position: 'absolute',
    width: 12,
    height: 12,
    borderColor: COLORS.brand.gold
  },
  cornerTL: {
    top: -2,
    left: -2,
    borderTopWidth: 3,
    borderLeftWidth: 3,
    borderTopLeftRadius: RADIUS.md
  },
  cornerTR: {
    top: -2,
    right: -2,
    borderTopWidth: 3,
    borderRightWidth: 3,
    borderTopRightRadius: RADIUS.md
  },
  cornerBL: {
    bottom: -2,
    left: -2,
    borderBottomWidth: 3,
    borderLeftWidth: 3,
    borderBottomLeftRadius: RADIUS.md
  },
  cornerBR: {
    bottom: -2,
    right: -2,
    borderBottomWidth: 3,
    borderRightWidth: 3,
    borderBottomRightRadius: RADIUS.md
  }
});
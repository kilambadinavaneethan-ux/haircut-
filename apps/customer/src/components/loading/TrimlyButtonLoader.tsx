import React from 'react';
import { TrimlyAnimationView } from './animations';
import { type LoadingAnimationId, LOADING_SIZES } from './LoadingAnimationRegistry';
import { useRandomLoader } from './useRandomLoader';

export interface TrimlyButtonLoaderProps {
  visible?: boolean;
  size?: number;
  color?: string;
  darkMode?: boolean;
  animationName?: LoadingAnimationId;
  random?: boolean;
}

/**
 * Compact 18–22px loader for buttons (Spinner Arc / Bouncing Dots / Spoke Spinner).
 * Keeps parent button dimensions fixed and prevents double-submission when paired with disabled state.
 */
export function TrimlyButtonLoader({
  visible = true,
  size = LOADING_SIZES.button,
  color = '#FAF8F3',
  darkMode = false,
  animationName,
  random = true
}: TrimlyButtonLoaderProps) {
  const state = useRandomLoader({
    visible,
    context: 'button',
    random,
    animationName
  });

  if (!state.shouldRender) return null;

  return (
    <TrimlyAnimationView
      id={state.animationId}
      size={Math.max(18, Math.min(24, size))}
      darkMode={darkMode}
      active={state.isActive}
      reducedMotion={state.reducedMotion}
      colorOverride={color}
    />
  );
}

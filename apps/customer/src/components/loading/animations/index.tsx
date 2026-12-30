import React from 'react';
import { type LoadingAnimationId, TRIMLY_LOADING_THEME } from '../LoadingAnimationRegistry';
import {
  BouncingBall,
  BouncingDots,
  EqualizerBars,
  IndeterminateBar,
  LiquidFill,
  Orbit,
  PulseRings,
  SkeletonShimmer,
  SpinnerArc,
  SquareMorph
} from './StandardAnimations';
import {
  BatteryCharge,
  ChasingSquares,
  DotGridWave,
  FlippingSquare,
  GradientRing,
  InfinityTrail,
  PercentageBar,
  SpokeSpinner,
  TextShimmer,
  TypingDots
} from './MoreAnimations';
import {
  BarberPole,
  GoldenLogoReveal,
  MovingComb,
  RotatingTrimlyLogo,
  ScissorsCutting
} from './TrimlyBrandAnimations';
import type { AnimationProps } from './shared';

export interface TrimlyAnimationViewProps {
  id: LoadingAnimationId;
  size: number;
  darkMode?: boolean;
  active?: boolean;
  reducedMotion?: boolean;
  progress?: number;
  colorOverride?: string;
}

export function TrimlyAnimationView({
  id,
  size,
  darkMode = false,
  active = true,
  reducedMotion = false,
  progress,
  colorOverride
}: TrimlyAnimationViewProps) {
  const pal = darkMode ? TRIMLY_LOADING_THEME.dark : TRIMLY_LOADING_THEME.light;
  const props: AnimationProps = {
    size,
    primaryColor: colorOverride || pal.primary,
    goldColor: colorOverride || pal.gold,
    goldLightColor: colorOverride || pal.goldLight,
    trackColor: colorOverride ? 'rgba(255,255,255,0.28)' : pal.track,
    textColor: colorOverride || pal.text,
    surfaceColor: pal.surface,
    darkMode,
    active,
    reducedMotion,
    progress
  };

  switch (id) {
    case 'bouncing_ball':
      return <BouncingBall {...props} />;
    case 'spinner_arc':
      return <SpinnerArc {...props} />;
    case 'bouncing_dots':
      return <BouncingDots {...props} />;
    case 'pulse_rings':
      return <PulseRings {...props} />;
    case 'indeterminate_bar':
      return <IndeterminateBar {...props} />;
    case 'skeleton_shimmer':
      return <SkeletonShimmer {...props} />;
    case 'orbit':
      return <Orbit {...props} />;
    case 'equalizer_bars':
      return <EqualizerBars {...props} />;
    case 'square_morph':
      return <SquareMorph {...props} />;
    case 'liquid_fill':
      return <LiquidFill {...props} />;
    case 'dot_grid_wave':
      return <DotGridWave {...props} />;
    case 'infinity_trail':
      return <InfinityTrail {...props} />;
    case 'flipping_square':
      return <FlippingSquare {...props} />;
    case 'gradient_ring':
      return <GradientRing {...props} />;
    case 'typing_dots':
      return <TypingDots {...props} />;
    case 'spoke_spinner':
      return <SpokeSpinner {...props} />;
    case 'percentage_bar':
      return <PercentageBar {...props} />;
    case 'chasing_squares':
      return <ChasingSquares {...props} />;
    case 'text_shimmer':
      return <TextShimmer {...props} />;
    case 'battery_charge':
      return <BatteryCharge {...props} />;
    case 'scissors_cutting':
      return <ScissorsCutting {...props} />;
    case 'moving_comb':
      return <MovingComb {...props} />;
    case 'rotating_trimly_logo':
      return <RotatingTrimlyLogo {...props} />;
    case 'barber_pole':
      return <BarberPole {...props} />;
    case 'golden_logo_reveal':
      return <GoldenLogoReveal {...props} />;
    default:
      return <SpinnerArc {...props} />;
  }
}

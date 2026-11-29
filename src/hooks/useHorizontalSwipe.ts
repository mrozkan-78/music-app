import { useMemo, useRef } from 'react';
import { Animated, PanResponder } from 'react-native';
import { triggerHaptic } from '../utils/haptics';

export type SwipeDirection = 'left' | 'right';

export interface UseHorizontalSwipeOptions {
  /** Enable or disable horizontal swipe recognition (default true). */
  enabled?: boolean;
  /** Optional gate checked before claiming a horizontal gesture (e.g. while scrubbing). */
  canStartSwipe?: () => boolean;
  /** Drag distance in px required to trigger the swipe action on release (default 72). */
  threshold?: number;
  /** Maximum direct translation in px before rubber-band damping (default 116). */
  maxDrag?: number;
  /** Allow swiping to the left (dx < 0). Default true. */
  allowLeft?: boolean;
  /** Allow swiping to the right (dx > 0). Default true. */
  allowRight?: boolean;
  /** Trigger light haptic feedback automatically when crossing the action threshold (default true). */
  hapticOnThreshold?: boolean;
  onSwipeLeft?: () => void;
  onSwipeRight?: () => void;
  onThresholdCross?: (direction: SwipeDirection) => void;
  /** Notifies parent components (e.g. useSwipeToDismiss) while a horizontal swipe is active. */
  onSwipeActiveChange?: (active: boolean) => void;
}

export function useHorizontalSwipe({
  enabled = true,
  canStartSwipe,
  threshold = 72,
  maxDrag = 116,
  allowLeft = true,
  allowRight = true,
  hapticOnThreshold = true,
  onSwipeLeft,
  onSwipeRight,
  onThresholdCross,
  onSwipeActiveChange,
}: UseHorizontalSwipeOptions) {
  const translateX = useRef(new Animated.Value(0)).current;
  const crossedDirectionRef = useRef<SwipeDirection | null>(null);

  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;

  const canStartRef = useRef(canStartSwipe);
  canStartRef.current = canStartSwipe;

  const thresholdRef = useRef(threshold);
  thresholdRef.current = threshold;

  const maxDragRef = useRef(maxDrag);
  maxDragRef.current = maxDrag;

  const allowLeftRef = useRef(allowLeft);
  allowLeftRef.current = allowLeft;

  const allowRightRef = useRef(allowRight);
  allowRightRef.current = allowRight;

  const hapticOnThresholdRef = useRef(hapticOnThreshold);
  hapticOnThresholdRef.current = hapticOnThreshold;

  const onSwipeLeftRef = useRef(onSwipeLeft);
  onSwipeLeftRef.current = onSwipeLeft;

  const onSwipeRightRef = useRef(onSwipeRight);
  onSwipeRightRef.current = onSwipeRight;

  const onThresholdCrossRef = useRef(onThresholdCross);
  onThresholdCrossRef.current = onThresholdCross;

  const onSwipeActiveChangeRef = useRef(onSwipeActiveChange);
  onSwipeActiveChangeRef.current = onSwipeActiveChange;

  const panResponder = useMemo(() => {
    const shouldClaimHorizontal = (gestureState: {
      dx: number;
      dy: number;
    }) => {
      if (!enabledRef.current) return false;
      if (canStartRef.current && !canStartRef.current()) return false;

      const absDx = Math.abs(gestureState.dx);
      const absDy = Math.abs(gestureState.dy);

      // Strict horizontal directional lock so vertical scrolling and swipe-to-dismiss stay intact.
      if (absDx <= 10 || absDx <= absDy * 1.6) {
        return false;
      }

      if (gestureState.dx > 0 && !allowRightRef.current) return false;
      if (gestureState.dx < 0 && !allowLeftRef.current) return false;

      return true;
    };

    return PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_evt, gestureState) =>
        shouldClaimHorizontal(gestureState),
      onMoveShouldSetPanResponderCapture: (_evt, gestureState) =>
        shouldClaimHorizontal(gestureState),
        onPanResponderGrant: () => {
          crossedDirectionRef.current = null;
          onSwipeActiveChangeRef.current?.(true);
        },
        onPanResponderMove: (_evt, gestureState) => {
          let dx = gestureState.dx;
          if (dx > 0 && !allowRightRef.current) dx = 0;
          if (dx < 0 && !allowLeftRef.current) dx = 0;

          const limit = maxDragRef.current;
          const absDx = Math.abs(dx);
          const damped =
            absDx <= limit
              ? dx
              : Math.sign(dx) * (limit + (absDx - limit) * 0.25);

          translateX.setValue(damped);

          const activeThreshold = thresholdRef.current;
          if (
            dx >= activeThreshold &&
            allowRightRef.current &&
            crossedDirectionRef.current !== 'right'
          ) {
            crossedDirectionRef.current = 'right';
            if (hapticOnThresholdRef.current) {
              triggerHaptic('light');
            }
            onThresholdCrossRef.current?.('right');
          } else if (
            dx <= -activeThreshold &&
            allowLeftRef.current &&
            crossedDirectionRef.current !== 'left'
          ) {
            crossedDirectionRef.current = 'left';
            if (hapticOnThresholdRef.current) {
              triggerHaptic('light');
            }
            onThresholdCrossRef.current?.('left');
          } else if (absDx < activeThreshold * 0.85) {
            crossedDirectionRef.current = null;
          }
        },
        onPanResponderRelease: (_evt, gestureState) => {
          const activeThreshold = thresholdRef.current;
          const triggeredRight =
            allowRightRef.current &&
            (gestureState.dx >= activeThreshold ||
              (gestureState.vx > 0.65 &&
                gestureState.dx > activeThreshold * 0.5));
          const triggeredLeft =
            allowLeftRef.current &&
            (gestureState.dx <= -activeThreshold ||
              (gestureState.vx < -0.65 &&
                gestureState.dx < -activeThreshold * 0.5));

          crossedDirectionRef.current = null;
          onSwipeActiveChangeRef.current?.(false);

          Animated.spring(translateX, {
            toValue: 0,
            useNativeDriver: true,
            friction: 8,
            tension: 70,
          }).start();

          if (triggeredRight) {
            onSwipeRightRef.current?.();
          } else if (triggeredLeft) {
            onSwipeLeftRef.current?.();
          }
        },
        onPanResponderTerminate: () => {
          crossedDirectionRef.current = null;
          onSwipeActiveChangeRef.current?.(false);
          Animated.spring(translateX, {
            toValue: 0,
            useNativeDriver: true,
            friction: 8,
            tension: 70,
          }).start();
        },
      onPanResponderTerminationRequest: () => false,
    });
  }, [translateX]);

  return {
    translateX,
    panHandlers: panResponder.panHandlers,
  };
}

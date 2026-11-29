import { useCallback, useEffect, useMemo, useRef } from 'react';
import { Animated, Dimensions, PanResponder } from 'react-native';

const SCREEN_HEIGHT = Dimensions.get('window').height;

interface UseSwipeToDismissOptions {
  visible: boolean;
  onClose: () => void;
  /**
   * Optional gate checked before claiming a vertical downward swipe.
   * Return false while scrubbing a slider, swiping cover art horizontally,
   * or when an inner list is scrolled down.
   */
  canStartDismiss?: () => boolean;
  /**
   * When false, PanResponder will not claim onStart (only onMove downward),
   * allowing inner ScrollView/FlatList touch handling to work seamlessly.
   */
  claimOnStart?: boolean;
}

export function useSwipeToDismiss({
  visible,
  onClose,
  canStartDismiss,
  claimOnStart = true,
}: UseSwipeToDismissOptions) {
  const translateY = useRef(new Animated.Value(SCREEN_HEIGHT)).current;
  const dismissLockedRef = useRef(false);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const canStartRef = useRef(canStartDismiss);
  canStartRef.current = canStartDismiss;

  const animateClose = useCallback(() => {
    dismissLockedRef.current = false;
    Animated.timing(translateY, {
      toValue: SCREEN_HEIGHT,
      duration: 210,
      useNativeDriver: true,
    }).start(() => {
      onCloseRef.current();
    });
  }, [translateY]);

  const animateCloseRef = useRef(animateClose);
  animateCloseRef.current = animateClose;

  useEffect(() => {
    if (visible) {
      dismissLockedRef.current = false;
      translateY.setValue(SCREEN_HEIGHT);
      Animated.timing(translateY, {
        toValue: 0,
        duration: 240,
        useNativeDriver: true,
      }).start();
    }
  }, [visible, translateY]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => {
          dismissLockedRef.current = false;
          return claimOnStart
            ? canStartRef.current
              ? canStartRef.current()
              : true
            : false;
        },
        onMoveShouldSetPanResponder: (_evt, gestureState) => {
          const allowed = canStartRef.current ? canStartRef.current() : true;
          return (
            allowed &&
            gestureState.dy > 6 &&
            Math.abs(gestureState.dy) > Math.abs(gestureState.dx) * 1.15
          );
        },
        onMoveShouldSetPanResponderCapture: (_evt, gestureState) => {
          const allowed = canStartRef.current ? canStartRef.current() : true;
          return (
            allowed &&
            gestureState.dy > 10 &&
            Math.abs(gestureState.dy) > Math.abs(gestureState.dx) * 1.35
          );
        },
        onPanResponderGrant: () => {
          dismissLockedRef.current = false;
        },
        onPanResponderMove: (_evt, gestureState) => {
          // Only lock and move vertically once downward movement dominates horizontal movement.
          if (
            !dismissLockedRef.current &&
            gestureState.dy > 6 &&
            Math.abs(gestureState.dy) > Math.abs(gestureState.dx) * 1.15
          ) {
            dismissLockedRef.current = true;
          }

          if (dismissLockedRef.current && gestureState.dy > 0) {
            translateY.setValue(gestureState.dy);
          } else if (gestureState.dy <= 0) {
            translateY.setValue(0);
          }
        },
        onPanResponderRelease: (_evt, gestureState) => {
          const wasLocked = dismissLockedRef.current;
          dismissLockedRef.current = false;

          if (
            (wasLocked || gestureState.dy > 18) &&
            (gestureState.dy > 80 || (gestureState.vy > 0.5 && gestureState.dy > 24))
          ) {
            animateCloseRef.current();
          } else {
            Animated.spring(translateY, {
              toValue: 0,
              useNativeDriver: true,
              bounciness: 5,
            }).start();
          }
        },
        onPanResponderTerminate: () => {
          dismissLockedRef.current = false;
          Animated.spring(translateY, {
            toValue: 0,
            useNativeDriver: true,
          }).start();
        },
        // Yield before vertical lock so child horizontal gestures (e.g. cover swipe) can claim cleanly;
        // once vertically locked, keep ownership until release.
        onPanResponderTerminationRequest: () => !dismissLockedRef.current,
      }),
    [translateY, claimOnStart]
  );

  const backdropOpacity = useMemo(
    () =>
      translateY.interpolate({
        inputRange: [0, SCREEN_HEIGHT],
        outputRange: [0.85, 0],
        extrapolate: 'clamp',
      }),
    [translateY]
  );

  return {
    translateY,
    backdropOpacity,
    panHandlers: panResponder.panHandlers,
    animateClose,
  };
}

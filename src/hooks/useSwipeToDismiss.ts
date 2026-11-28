import { useCallback, useEffect, useMemo, useRef } from 'react';
import { Animated, Dimensions, PanResponder } from 'react-native';

const SCREEN_HEIGHT = Dimensions.get('window').height;

interface UseSwipeToDismissOptions {
  visible: boolean;
  onClose: () => void;
  /**
   * Optional gate checked before claiming a vertical downward swipe.
   * Return false while scrubbing a slider or when an inner list is scrolled down.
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
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const canStartRef = useRef(canStartDismiss);
  canStartRef.current = canStartDismiss;

  const animateClose = useCallback(() => {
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
        onStartShouldSetPanResponder: () =>
          claimOnStart ? (canStartRef.current ? canStartRef.current() : true) : false,
        onMoveShouldSetPanResponder: (_evt, gestureState) => {
          const allowed = canStartRef.current ? canStartRef.current() : true;
          return (
            allowed &&
            gestureState.dy > 8 &&
            Math.abs(gestureState.dy) > Math.abs(gestureState.dx) * 1.2
          );
        },
        onMoveShouldSetPanResponderCapture: (_evt, gestureState) => {
          const allowed = canStartRef.current ? canStartRef.current() : true;
          return (
            allowed &&
            gestureState.dy > 12 &&
            Math.abs(gestureState.dy) > Math.abs(gestureState.dx) * 1.4
          );
        },
        onPanResponderMove: (_evt, gestureState) => {
          if (gestureState.dy > 0) {
            translateY.setValue(gestureState.dy);
          } else {
            translateY.setValue(0);
          }
        },
        onPanResponderRelease: (_evt, gestureState) => {
          if (gestureState.dy > 80 || gestureState.vy > 0.5) {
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
          Animated.spring(translateY, {
            toValue: 0,
            useNativeDriver: true,
          }).start();
        },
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

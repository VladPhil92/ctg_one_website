'use client';

import React from 'react';
import { LazyMotion } from 'framer-motion';

const loadFeatures = () => import('./motionFeatures').then((mod) => mod.default);

/**
 * Provides framer-motion features on demand. Components use the lightweight
 * `m` primitives; the animation engine downloads after first paint and the
 * server-rendered markup (already fully visible) is unaffected.
 */
export function LazyMotionProvider({ children }: { children: React.ReactNode }) {
  return <LazyMotion features={loadFeatures} strict>{children}</LazyMotion>;
}

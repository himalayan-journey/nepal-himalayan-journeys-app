import React, { lazy, Suspense } from 'react';
import { RoutePoint } from '../types';

const RouteMapInner = lazy(() =>
  import('./RouteMap').then((m) => ({ default: m.RouteMap })),
);

interface LazyRouteMapProps {
  points: RoutePoint[];
  heightClass?: string;
}

export function LazyRouteMap({ points, heightClass = 'h-[360px]' }: LazyRouteMapProps) {
  if (!points || points.length === 0) return null;

  return (
    <Suspense
      fallback={
        <div
          aria-busy="true"
          className={`w-full ${heightClass} border border-[#1C201E]/12 bg-[#EAE4D9] animate-pulse`}
        />
      }
    >
      <RouteMapInner points={points} heightClass={heightClass} />
    </Suspense>
  );
}

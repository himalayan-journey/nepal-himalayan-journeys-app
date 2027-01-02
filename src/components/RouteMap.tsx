import React, { useEffect, useMemo, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useApp } from '../context/AppContext';
import { RoutePoint } from '../types';

interface RouteMapProps {
  points: RoutePoint[];
  heightClass?: string;
}

export function RouteMap({ points, heightClass = 'h-[360px]' }: RouteMapProps) {
  const { t } = useApp();
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tRef = useRef(t);
  tRef.current = t;

  const pointsSignature = useMemo(() => JSON.stringify(points), [points]);

  useEffect(() => {
    const parsedPoints = points;
    if (!containerRef.current || parsedPoints.length === 0) return;

    if (mapRef.current) {
      mapRef.current.remove();
      mapRef.current = null;
    }

    const map = L.map(containerRef.current, {
      scrollWheelZoom: false,
    });
    mapRef.current = map;

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 15,
    }).addTo(map);

    const latLngs: L.LatLngExpression[] = points.map((p) => [p.lat, p.lng]);

    if (latLngs.length > 1) {
      L.polyline(latLngs, {
        color: '#1E4D6B',
        weight: 3,
        dashArray: '6, 6',
        opacity: 0.9,
      }).addTo(map);
    }

    points.forEach((point, idx) => {
      const marker = L.circleMarker([point.lat, point.lng], {
        radius: idx === 0 || idx === points.length - 1 ? 8 : 6,
        fillColor: idx === 0 ? '#1A3C2F' : idx === points.length - 1 ? '#B45309' : '#1E4D6B',
        color: '#FFFFFF',
        weight: 2,
        opacity: 1,
        fillOpacity: 1,
      }).addTo(map);

      const popupContent = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = `${idx + 1}. ${point.name}`;
      const meta = document.createElement('div');
      const elevLabel = tRef.current('routeMap.popupElevation', { value: point.elevationM.toLocaleString() });
      meta.textContent = `${elevLabel}${point.note ? ` · ${point.note}` : ''}`;
      meta.style.marginTop = '4px';
      meta.style.color = '#5A625D';
      popupContent.appendChild(title);
      popupContent.appendChild(meta);
      marker.bindPopup(popupContent);
    });

    if (latLngs.length === 1) {
      map.setView(latLngs[0], 11);
    } else {
      map.fitBounds(L.latLngBounds(latLngs), { padding: [36, 36] });
    }

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, [pointsSignature]);

  if (!points || points.length === 0) return null;

  const elevations = points.map((p) => p.elevationM);
  const maxEl = Math.max(...elevations, 100);
  const minEl = Math.min(...elevations, 0);
  const range = Math.max(maxEl - minEl, 200);

  const svgPoints = points
    .map((p, i) => {
      const x = points.length === 1 ? 50 : (i / (points.length - 1)) * 100;
      const y = 85 - ((p.elevationM - minEl) / range) * 65;
      return `${x.toFixed(2)},${y.toFixed(2)}`;
    })
    .join(' ');

  return (
    <div className="space-y-4">
      <div className="relative w-full border border-[#1C201E]/12 overflow-hidden bg-[#EAE4D9]">
        <div ref={containerRef} className={`w-full ${heightClass}`} />
      </div>

      {points.length > 1 && (
        <div className="bg-[#F5F2EC] p-5 border border-[#1C201E]/8">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
            <h3 className="font-display text-base text-[#1A3C2F]">
              {t('routeMap.elevationProfileTitle')}
            </h3>
            <span className="text-xs text-[#5A625D] tabular-nums">
              {t('common.elevationMeters', { value: minEl.toLocaleString() })} –{' '}
              {t('common.elevationMeters', { value: maxEl.toLocaleString() })}
            </span>
          </div>
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="w-full h-28 overflow-visible"
            aria-label={t('routeMap.chartAria')}
          >
            <polygon
              points={`0,95 ${svgPoints} 100,95`}
              fill="#1E4D6B"
              fillOpacity="0.14"
            />
            <polyline
              points={svgPoints}
              fill="none"
              stroke="#1E4D6B"
              strokeWidth="1.2"
              vectorEffect="non-scaling-stroke"
            />
            {points.map((p, i) => {
              const x = (i / (points.length - 1)) * 100;
              const y = 85 - ((p.elevationM - minEl) / range) * 65;
              return (
                <circle
                  key={p.name + i}
                  cx={x}
                  cy={y}
                  r="1.4"
                  fill="#1A3C2F"
                />
              );
            })}
          </svg>
          <div className="flex flex-wrap justify-between gap-x-4 gap-y-2 mt-2 text-xs text-[#5A625D]">
            {points.map((p, i) => (
              <div key={p.name + i} className="min-w-0">
                <div className="font-medium text-[#1C201E]">{p.name}</div>
                <div className="tabular-nums">
                  {t('common.elevationMeters', { value: p.elevationM.toLocaleString() })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

import { ItineraryDay, SiteSettings } from '../types';

export interface ItineraryPdfOptions {
  title: string;
  subtitle?: string;
  region?: string;
  overview?: string;
  days: ItineraryDay[];
  dataVerified?: boolean;
  verificationNote?: string;
  settings: SiteSettings;
}

export async function exportItineraryToPdf(opts: ItineraryPdfOptions): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 44;
  const contentWidth = pageWidth - margin * 2;
  let y = 0;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 54) {
      doc.addPage();
      y = 48;
    }
  };

  const writeWrapped = (
    text: string,
    x: number,
    fontSize: number,
    color: [number, number, number],
    maxWidth = contentWidth,
    lineHeight = 1.4,
    fontStyle: 'normal' | 'bold' | 'italic' = 'normal',
  ) => {
    if (!text.trim()) return;
    doc.setFont('helvetica', fontStyle);
    doc.setFontSize(fontSize);
    doc.setTextColor(...color);
    const lines = doc.splitTextToSize(text, maxWidth) as string[];
    const step = fontSize * lineHeight;
    for (const line of lines) {
      ensureSpace(step + 2);
      doc.text(line, x, y);
      y += step;
    }
  };

  // Forest Header Banner
  doc.setFillColor(26, 60, 47);
  doc.rect(0, 0, pageWidth, 108, 'F');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(218, 224, 219);
  doc.text(opts.settings.companyName.toUpperCase(), margin, 34);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.setTextColor(255, 255, 255);
  const titleLines = doc.splitTextToSize(opts.title, contentWidth) as string[];
  doc.text(titleLines.slice(0, 2), margin, 60);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(232, 228, 218);
  const metaParts = [`${opts.days.length} Days`];
  if (opts.region) metaParts.push(opts.region);
  doc.text(metaParts.join('  ·  '), margin, 90);

  y = 132;

  if (opts.subtitle) {
    writeWrapped(opts.subtitle, margin, 11, [30, 77, 107], contentWidth, 1.4, 'italic');
    y += 6;
  }

  if (opts.overview) {
    writeWrapped(opts.overview, margin, 10, [52, 60, 56], contentWidth, 1.45);
    y += 10;
  }

  if (!opts.dataVerified) {
    const notice =
      opts.verificationNote ||
      'Planning Notice: Exact schedules, travel durations, distances, altitudes, and supplier rates are indicative until confirmed in your written quotation.';
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    const nLines = doc.splitTextToSize(notice, contentWidth - 20) as string[];
    const boxH = nLines.length * 12 + 16;
    ensureSpace(boxH + 8);
    doc.setFillColor(245, 242, 236);
    doc.setDrawColor(215, 209, 198);
    doc.rect(margin, y, contentWidth, boxH, 'FD');
    doc.setTextColor(72, 78, 74);
    doc.text(nLines, margin + 10, y + 14);
    y += boxH + 18;
  }

  // Day-by-Day Entries
  opts.days.forEach((day, idx) => {
    const dayNum = day.day || idx + 1;
    ensureSpace(72);

    // Subtle divider line
    if (idx > 0) {
      doc.setDrawColor(222, 219, 212);
      doc.line(margin, y, pageWidth - margin, y);
      y += 14;
    }

    // Day Header
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(30, 77, 107);
    const tagParts = [`DAY ${dayNum}`];
    if (day.destination) tagParts.push(day.destination.toUpperCase());
    if (day.elevationVerified && day.altitudeM && day.altitudeM > 0) {
      tagParts.push(`${day.altitudeM.toLocaleString()} m`);
    }
    doc.text(tagParts.join('  ·  '), margin, y);
    y += 14;

    writeWrapped(day.title || `Day ${dayNum}`, margin, 13, [26, 60, 47], contentWidth, 1.3, 'bold');
    y += 4;

    if (day.description) {
      writeWrapped(day.description, margin, 9.5, [55, 62, 58], contentWidth, 1.45);
      y += 5;
    }

    // Route & Logistics line
    const logistics: string[] = [];
    if (day.startPoint || day.endPoint) {
      logistics.push(`Route: ${day.startPoint || '—'} → ${day.endPoint || '—'}`);
    }
    if (day.transportation) logistics.push(`Transport: ${day.transportation}`);
    if (day.walkingDuration) logistics.push(`Walking: ${day.walkingDuration}`);
    if (day.drivingDuration) logistics.push(`Driving: ${day.drivingDuration}`);
    if (day.distanceVerified && day.approxDistance) {
      logistics.push(`Distance: ${day.approxDistance}`);
    }
    if (logistics.length > 0) {
      writeWrapped(logistics.join('  |  '), margin, 8.5, [85, 92, 88], contentWidth, 1.4);
      y += 4;
    }

    // Activities bullets
    if (day.activities && day.activities.length > 0) {
      writeWrapped('Activities:', margin, 9, [28, 32, 30], contentWidth, 1.35, 'bold');
      for (const act of day.activities) {
        writeWrapped(`• ${act}`, margin + 10, 9, [55, 62, 58], contentWidth - 10, 1.35);
      }
      y += 3;
    }

    // Meals & Accommodation
    const mealParts: string[] = [];
    if (day.breakfast) mealParts.push(`B: ${day.breakfast}`);
    if (day.lunch) mealParts.push(`L: ${day.lunch}`);
    if (day.dinner) mealParts.push(`D: ${day.dinner}`);
    if (mealParts.length === 0 && day.meals) mealParts.push(`Meals: ${day.meals}`);

    if (mealParts.length > 0) {
      writeWrapped(mealParts.join('  ·  '), margin, 8.5, [72, 78, 74], contentWidth, 1.35);
    }
    if (day.accommodation) {
      writeWrapped(`Overnight: ${day.accommodation}`, margin, 8.5, [72, 78, 74], contentWidth, 1.35);
    }
    if (day.importantNotes) {
      y += 2;
      writeWrapped(`Notes: ${day.importantNotes}`, margin, 8.5, [110, 74, 30], contentWidth, 1.35, 'italic');
    }
    y += 12;
  });

  // Footer with page numbers
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(225, 222, 215);
    doc.line(margin, pageHeight - 36, pageWidth - margin, pageHeight - 36);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(105, 112, 108);
    const contact = [opts.settings.companyName, opts.settings.email, opts.settings.phone]
      .filter(Boolean)
      .join('  ·  ');
    doc.text(contact, margin, pageHeight - 22);
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - margin, pageHeight - 22, {
      align: 'right',
    });
  }

  const safeFile = opts.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
  doc.save(`${safeFile || 'itinerary'}.pdf`);
}

import { sanitizeCsvCell } from './firestoreValidation';
import { InquiryRecord, InquiryStatus, NotificationEventType, SiteSettings } from '../types';

export const BOOKING_STATUS_ORDER: InquiryStatus[] = [
  'new_inquiry',
  'cost_requested',
  'under_review',
  'quotation_sent',
  'awaiting_confirmation',
  'confirmed',
  'payment_pending',
  'partially_paid',
  'fully_paid',
  'completed',
  'cancelled',
];

export function normalizeBookingStatus(status: InquiryStatus): InquiryStatus {
  if (status === 'new') return 'new_inquiry';
  if (status === 'contacted') return 'under_review';
  if (status === 'quoted') return 'quotation_sent';
  if (status === 'archived') return 'cancelled';
  return status;
}

export function getStatusAccentClass(status: InquiryStatus): string {
  const norm = normalizeBookingStatus(status);
  switch (norm) {
    case 'new_inquiry':
      return 'text-[#1E4D6B]';
    case 'cost_requested':
    case 'under_review':
    case 'awaiting_confirmation':
    case 'payment_pending':
      return 'text-[#9A6B1A]';
    case 'quotation_sent':
    case 'partially_paid':
      return 'text-[#1E4D6B]';
    case 'confirmed':
    case 'fully_paid':
    case 'completed':
      return 'text-[#1A3C2F]';
    case 'cancelled':
      return 'text-[#991B1B]';
    default:
      return 'text-[#5A625D]';
  }
}

export function buildWhatsAppUrl(rawNumber: string, text: string): string | null {
  const digits = rawNumber.replace(/[^\d]/g, '');
  if (digits.length < 7) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

export function buildMailtoUrl(to: string, subject: string, body: string): string {
  const safeTo = to.trim();
  return `mailto:${encodeURIComponent(safeTo)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function buildNotificationTemplate(
  event: NotificationEventType,
  inq: InquiryRecord,
  settings: SiteSettings,
  statusLabel: string,
): { subject: string; body: string } {
  const trip = inq.packageTitle || inq.preferredDestination || 'Nepal Journey';
  const ref = inq.referenceCode;
  const header = `Namaste ${inq.fullName},\n\n`;
  const footer = `\n\nWarm regards,\n${settings.companyName}\n${settings.email} | ${settings.phone}\nWhatsApp: ${settings.whatsapp}`;

  switch (event) {
    case 'acknowledgment':
      return {
        subject: `Inquiry Received [${ref}] — ${trip}`,
        body: `${header}Thank you for submitting an inquiry with ${settings.companyName} for "${trip}".\n\nReference Code: ${ref}\nCurrent Status: ${statusLabel}\n\nPlease note that this message acknowledges receipt of your inquiry only and does not represent a confirmed booking. Our team is reviewing availability, logistics, and pricing and will follow up shortly.${footer}`,
      };
    case 'quotation':
      return {
        subject: `Quotation Proposal [${ref}] — ${trip}`,
        body: `${header}We have prepared a quotation for your requested journey "${trip}".\n\nReference Code: ${ref}\n${inq.quotationAmountNpr && inq.quotationAmountNpr > 0 ? `Quoted Amount: ${inq.quotationCurrency || 'NPR'} ${inq.quotationAmountNpr.toLocaleString()}\n` : ''}${inq.quotationSummary ? `\nQuotation Summary:\n${inq.quotationSummary}\n` : ''}\nPlease reply to this email or contact us on WhatsApp to discuss any adjustments before confirmation.${footer}`,
      };
    case 'confirmation':
      return {
        subject: `Booking Confirmed [${ref}] — ${trip}`,
        body: `${header}We are pleased to confirm your booking with ${settings.companyName}.\n\nReference Code: ${ref}\nJourney: ${trip}\nPreferred Date: ${inq.travelDate || 'As agreed'}\nTravelers: ${inq.travelersCount || 1}\nStatus: Confirmed\n\nPlease review our attached/written terms and reach out anytime with flight details or special requirements.${footer}`,
      };
    case 'cancellation':
      return {
        subject: `Cancellation Update [${ref}] — ${trip}`,
        body: `${header}This is regarding your cancellation request for "${trip}" (Reference: ${ref}).\n\nCurrent Status: Cancelled\nAny applicable supplier cancellation conditions or refund timelines will follow our written booking agreement. Please let us know if you would like to reschedule for future dates.${footer}`,
      };
    case 'new_inquiry':
    case 'update':
    default:
      return {
        subject: `Booking Update [${ref}] — ${trip}`,
        body: `${header}We are sharing an update regarding your travel inquiry for "${trip}".\n\nReference Code: ${ref}\nCurrent Status: ${statusLabel}\n\nPlease let us know if you have any questions or updates to your travel dates.${footer}`,
      };
  }
}

/**
 * Integration Hook: Automated "Thank You + Request Cost Details" Email
 * ----------------------------------------------------------------------
 * Call this helper right after a visitor submits an inquiry or clicks
 * "Request Cost Details" on the post-submit confirmation screen.
 *
 * Plug in your preferred email delivery provider here later:
 * 1) EmailJS (client-side or server-side):
 *    await emailjs.send(SERVICE_ID, TEMPLATE_ID, {
 *      to_email: inquiry.email,
 *      to_name: inquiry.fullName,
 *      reference_code: inquiry.referenceCode,
 *      trip_title: inquiry.packageTitle || inquiry.preferredDestination || 'Nepal Journey',
 *      cost_detail_requested: Boolean(inquiry.costDetailRequested),
 *    }, PUBLIC_KEY);
 *
 * 2) Firebase Trigger Email Extension (Firestore `/mail` collection):
 *    await addDoc(collection(db, 'mail'), {
 *      to: inquiry.email,
 *      message: { subject, text: body },
 *      inquiryId: inquiry.id,
 *    });
 */
export async function triggerInquiryCostDetailEmailHook(
  inquiry: InquiryRecord,
  settings: SiteSettings,
  options: { costDetailRequested: boolean },
): Promise<{ prepared: boolean; subject: string; body: string }> {
  const statusLabel = options.costDetailRequested ? 'Cost Details Requested' : 'New Inquiry';
  const template = buildNotificationTemplate('acknowledgment', inquiry, settings, statusLabel);
  return {
    prepared: true,
    subject: options.costDetailRequested
      ? `Cost Details Requested [${inquiry.referenceCode}] — ${inquiry.packageTitle || inquiry.preferredDestination || 'Nepal Journey'}`
      : template.subject,
    body: template.body,
  };
}

export function exportBookingsToCsv(records: InquiryRecord[], getStatusLabel: (s: InquiryStatus) => string) {
  const headers = [
    'Reference Code',
    'Type',
    'Status',
    'Full Name',
    'Email',
    'Phone',
    'WhatsApp',
    'Country',
    'Package / Destination',
    'Travel Date',
    'Alt / End Date',
    'Adults',
    'Children',
    'Total Travelers',
    'Format',
    'Accommodation',
    'Transport',
    'Budget',
    'Quotation Amount',
    'Quotation Currency',
    'Payments Recorded',
    'Special Requirements',
    'Message',
  ];

  const rows = records.map((r) => {
    const totalPaid = (r.payments ?? []).reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
    return [
      r.referenceCode,
      r.inquiryType,
      getStatusLabel(r.status),
      r.fullName,
      r.email,
      r.phone ?? '',
      r.whatsapp ?? '',
      r.country ?? '',
      r.packageTitle || r.preferredDestination || '',
      r.travelDate ?? '',
      r.altTravelDate || r.travelEndDate || '',
      r.adultsCount ?? '',
      r.childrenCount ?? '',
      r.travelersCount ?? '',
      r.tourFormat ?? '',
      r.accommodationPref ?? '',
      r.transportPref ?? '',
      r.budgetRange ?? '',
      r.quotationAmountNpr ?? '',
      r.quotationCurrency ?? '',
      totalPaid > 0 ? totalPaid : '',
      r.specialRequirements ?? '',
      r.message,
    ]
      .map(sanitizeCsvCell)
      .join(',');
  });

  const csv = [headers.map(sanitizeCsvCell).join(','), ...rows].join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `bookings-export-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export async function exportBookingToPdf(
  inq: InquiryRecord,
  settings: SiteSettings,
  statusLabel: string,
  includeInternalAdmin = false,
): Promise<void> {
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

  const writeLine = (
    label: string,
    value?: string | number,
    boldLabel = true,
  ) => {
    const valStr = value !== undefined && value !== null ? String(value).trim() : '';
    if (!valStr) return;
    doc.setFontSize(9.5);
    const fullText = boldLabel ? `${label}: ${valStr}` : valStr;
    const lines = doc.splitTextToSize(fullText, contentWidth) as string[];
    for (const line of lines) {
      ensureSpace(14);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(40, 46, 42);
      doc.text(line, margin, y);
      y += 13.5;
    }
  };

  // Header
  doc.setFillColor(26, 60, 47);
  doc.rect(0, 0, pageWidth, 96, 'F');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(220, 226, 221);
  doc.text(settings.companyName.toUpperCase(), margin, 32);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(255, 255, 255);
  doc.text(
    includeInternalAdmin ? 'Booking & Inquiry Record' : 'Inquiry Acknowledgment Summary',
    margin,
    56,
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(232, 228, 218);
  doc.text(`Ref: ${inq.referenceCode}  ·  Status: ${statusLabel}`, margin, 78);

  y = 122;

  if (!includeInternalAdmin || normalizeBookingStatus(inq.status) !== 'confirmed') {
    const notice =
      'Notice: An inquiry submission is not a confirmed booking or binding price quote until formally confirmed in writing.';
    doc.setFillColor(245, 242, 236);
    doc.rect(margin, y, contentWidth, 30, 'F');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(72, 78, 74);
    doc.text(notice, margin + 10, y + 18);
    y += 46;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(30, 77, 107);
  doc.text('Traveler & Trip Details', margin, y);
  y += 16;

  writeLine('Full Name', inq.fullName);
  writeLine('Email', inq.email);
  writeLine('Phone', inq.phone);
  writeLine('WhatsApp', inq.whatsapp);
  writeLine('Country', inq.country);
  writeLine('Request Type', inq.inquiryType.replace('_', ' '));
  writeLine('Package / Tour', inq.packageTitle);
  writeLine('Preferred Destination', inq.preferredDestination);
  writeLine('Preferred Travel Date', inq.travelDate);
  writeLine('Alternative Travel Date', inq.altTravelDate);
  writeLine('Travel End Date', inq.travelEndDate);
  if (inq.adultsCount !== undefined) writeLine('Adults', inq.adultsCount);
  if (inq.childrenCount !== undefined && inq.childrenCount > 0) writeLine('Children', inq.childrenCount);
  writeLine('Total Travelers', inq.travelersCount);
  writeLine('Tour Format', inq.tourFormat);
  writeLine('Travel Style', inq.travelStyle);
  writeLine('Accommodation Preference', inq.accommodationPref);
  writeLine('Transportation Preference', inq.transportPref);
  writeLine('Budget Tier', inq.budgetRange);
  if (inq.interests && inq.interests.length > 0) writeLine('Activities / Interests', inq.interests.join(', '));
  writeLine('Special Requirements', inq.specialRequirements);
  writeLine('Message', inq.message);

  if (includeInternalAdmin) {
    if (inq.quotationAmountNpr || inq.quotationSummary) {
      y += 12;
      ensureSpace(40);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(30, 77, 107);
      doc.text('Quotation Details', margin, y);
      y += 16;
      if (inq.quotationAmountNpr && inq.quotationAmountNpr > 0) {
        writeLine('Quoted Amount', `${inq.quotationCurrency || 'NPR'} ${inq.quotationAmountNpr.toLocaleString()}`);
      }
      writeLine('Quotation Sent', inq.quotationSentAt);
      writeLine('Summary', inq.quotationSummary);
    }

    if (inq.payments && inq.payments.length > 0) {
      y += 12;
      ensureSpace(40);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(30, 77, 107);
      doc.text('Recorded Payments (No Card Details Stored)', margin, y);
      y += 16;
      inq.payments.forEach((p) => {
        writeLine(
          p.date,
          `${p.currency} ${Number(p.amount).toLocaleString()} via ${p.method} (Ref: ${p.reference || 'N/A'})${p.note ? ` — ${p.note}` : ''}`,
        );
      });
    }

    if (inq.internalNotes) {
      y += 12;
      ensureSpace(40);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(30, 77, 107);
      doc.text('Internal Admin Notes', margin, y);
      y += 16;
      writeLine('', inq.internalNotes, false);
    }

    if (inq.communications && inq.communications.length > 0) {
      y += 12;
      ensureSpace(40);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(30, 77, 107);
      doc.text('Communication History', margin, y);
      y += 16;
      inq.communications.slice(-20).forEach((c) => {
        writeLine(`${c.timestamp.slice(0, 10)} [${c.type}]`, c.summary);
      });
    }
  }

  doc.setDrawColor(225, 222, 215);
  doc.line(margin, pageHeight - 36, pageWidth - margin, pageHeight - 36);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(105, 112, 108);
  doc.text(
    [settings.companyName, settings.email, settings.phone].filter(Boolean).join('  ·  '),
    margin,
    pageHeight - 22,
  );

  doc.save(`booking-${inq.referenceCode.toLowerCase()}.pdf`);
}

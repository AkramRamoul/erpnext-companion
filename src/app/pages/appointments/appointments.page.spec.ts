import { TestBed } from '@angular/core/testing';
import { AlertController, LoadingController, ModalController, ToastController } from '@ionic/angular';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CompanyService } from '../../core/company.service';
import { ErpnextService } from '../../core/erpnext.service';
import type { MrzResult } from '../../core/mrz';
import { parseLines } from '../../core/mrz';
import { SessionService } from '../../core/session.service';

import { AppointmentsPage } from './appointments.page';

// ICAO 9303 specimen, not a real person.
const CARD = parseLines('TD1', [
  'I<UTOD231458907<<<<<<<<<<<<<<<',
  '7408122F1204159UTO<<<<<<<<<<<6',
  'ERIKSSON<<ANNA<MARIA<<<<<<<<<<',
]);

interface Dismissed {
  data?: unknown;
  role: string;
}

describe('AppointmentsPage', () => {
  const erp = {
    getAppointments: vi.fn(),
    sendScan: vi.fn(),
    isScanClaimed: vi.fn(),
  };
  const company = { ensure: vi.fn(), current: vi.fn() };
  const session = { handleAuthError: vi.fn() };
  let scan: Dismissed;
  /** Buttons staff tap on successive alerts. */
  let answers: string[];
  let alerts: string[];
  let toasts: string[];
  let page: AppointmentsPage;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.resetAllMocks();
    scan = { data: CARD, role: 'scan' };
    answers = [];
    alerts = [];
    toasts = [];
    company.current.mockReturnValue({ name: 'Demo Clinic', default_currency: 'DZD' });
    session.handleAuthError.mockResolvedValue(false);
    erp.sendScan.mockResolvedValue({ id: 'scan-1', action: 'appointment' });
    erp.isScanClaimed.mockResolvedValue(true);
    const present = (): Promise<void> => Promise.resolve();

    TestBed.configureTestingModule({
      providers: [
        { provide: ErpnextService, useValue: erp },
        { provide: CompanyService, useValue: company },
        { provide: SessionService, useValue: session },
        {
          provide: ModalController,
          useValue: {
            create: () => Promise.resolve({ present, onWillDismiss: () => Promise.resolve(scan) }),
          },
        },
        {
          provide: AlertController,
          useValue: {
            create: ({ header }: { header: string }) => {
              alerts.push(header);
              return Promise.resolve({
                present,
                onDidDismiss: () => Promise.resolve({ role: answers.shift() ?? 'cancel' }),
              });
            },
          },
        },
        { provide: LoadingController, useValue: { create: () => Promise.resolve({ present, dismiss: present }) } },
        {
          provide: ToastController,
          useValue: {
            create: ({ message }: { message: string }) => {
              toasts.push(message);
              return Promise.resolve({ present });
            },
          },
        },
      ],
    });
    page = TestBed.runInInjectionContext(() => new AppointmentsPage());
  });

  afterEach(() => vi.useRealTimers());

  const runScan = async (): Promise<void> => {
    const done = page.scanId();
    await vi.advanceTimersByTimeAsync(30_000);
    await done;
  };

  describe('after a scan', () => {
    it('sends nothing when the scanner is closed', async () => {
      scan = { role: 'cancel' };
      await runScan();
      expect(erp.sendScan).not.toHaveBeenCalled();
    });

    it('sends the card straight to ERPNext, without asking anything', async () => {
      await runScan();
      expect(erp.sendScan).toHaveBeenCalledExactlyOnceWith({
        first_name: 'ANNA MARIA',
        last_name: 'ERIKSSON',
        dob: '1974-08-12',
        sex: 'Female',
        id_number: 'D23145890',
        id_type: 'Carte nationale',
      });
      expect(erp.isScanClaimed).toHaveBeenCalledWith('scan-1');
      expect(alerts).toEqual([]);
    });

    it.each([
      ['appointment', 'Patient found'],
      ['patient', 'Not registered yet'],
      ['choose', 'Choose on the PC'],
    ])('says what opened on the PC: %s', async (action, text) => {
      erp.sendScan.mockResolvedValue({ id: 'scan-1', action });
      await runScan();
      expect(toasts).toHaveLength(1);
      expect(toasts[0]).toContain(text);
    });

    it.each([
      ['P', 'Passeport'],
      ['DL', 'Permis de conduire'],
      ['I', 'Carte nationale'],
    ])('records document code %s as %s', async (documentCode, idType) => {
      scan = { data: { ...CARD, documentCode } satisfies MrzResult, role: 'scan' };
      await runScan();
      expect(erp.sendScan).toHaveBeenCalledWith(expect.objectContaining({ id_type: idType }));
    });

    it('says when no PC answers, and sends it again on "Try again"', async () => {
      answers = ['retry', 'cancel'];
      erp.isScanClaimed.mockResolvedValue(false);
      await runScan();
      expect(alerts).toEqual(['Not opened', 'Not opened']);
      expect(erp.sendScan).toHaveBeenCalledTimes(2);
    });

    it('says what was found without waiting for the PC', async () => {
      erp.isScanClaimed.mockResolvedValue(false);
      const done = page.scanId();
      await vi.advanceTimersByTimeAsync(0);
      expect(toasts).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(30_000);
      await done;
    });

    it('says when ERPNext refuses the scan', async () => {
      erp.sendScan.mockRejectedValue(new Error('refused'));
      await runScan();
      expect(alerts).toEqual(['Not opened']);
      expect(toasts).toEqual([]);
    });
  });

  describe('appointment list', () => {
    it('loads the company in use now, not the first one loaded', async () => {
      company.ensure.mockResolvedValue({ name: 'Demo Clinic' });
      company.current.mockReturnValue({ name: 'Demo Clinic Annex' });
      erp.getAppointments.mockResolvedValue([]);
      page.setDate('2026-09-03');
      await vi.advanceTimersByTimeAsync(0);
      expect(erp.getAppointments).toHaveBeenCalledWith('Demo Clinic Annex', '2026-09-03');
    });

    it('ignores a slow answer for a day that is no longer selected', async () => {
      let slow: (rows: unknown[]) => void = () => undefined;
      erp.getAppointments
        .mockReturnValueOnce(new Promise((r) => (slow = r)))
        .mockResolvedValueOnce([{ name: 'second day' }]);
      page.setDate('2026-09-03');
      await vi.advanceTimersByTimeAsync(0);
      page.setDate('2026-09-06');
      await vi.advanceTimersByTimeAsync(0);
      slow([{ name: 'first day' }]);
      await vi.advanceTimersByTimeAsync(0);
      expect(page.appointments().map((a) => a.name)).toEqual(['second day']);
    });

    it('shows an error instead of an empty day when loading fails', async () => {
      erp.getAppointments.mockRejectedValue(new Error('down'));
      await page.reload();
      expect(page.error()).toContain('appointments');
      expect(page.loading()).toBe(false);
    });

    it('formats times with or without a leading zero', () => {
      expect(page.time('9:00:00')).toBe('09:00');
      expect(page.time('14:30:00')).toBe('14:30');
      expect(page.time(null)).toBe('');
    });
  });
});

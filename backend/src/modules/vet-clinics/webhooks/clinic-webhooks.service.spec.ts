import { ClinicWebhook, ClinicWebhookDelivery } from './clinic-webhook.entity';
import {
  ClinicWebhooksService,
  SIGNATURE_HEADER,
  TIMESTAMP_HEADER,
  WEBHOOK_MAX_RETRIES,
  signWebhookPayload,
} from './clinic-webhooks.service';

const CLINIC = '11111111-1111-4111-8111-111111111111';

function makeService(hooks: Partial<ClinicWebhook>[], appointments: { vetClinicId: string }[] = []) {
  const saved: ClinicWebhookDelivery[] = [];
  const webhookRepo = {
    create: jest.fn((v) => v),
    save: jest.fn(async (v) => ({ id: 'hook-new', createdAt: new Date(), ...v })),
    find: jest.fn(async () => hooks),
    findOne: jest.fn(),
    remove: jest.fn(),
    createQueryBuilder: jest.fn(() => {
      const qb: any = {
        addSelect: () => qb,
        where: (_: string, params: { clinicIds: string[] }) => {
          qb.clinicIds = params.clinicIds;
          return qb;
        },
        andWhere: () => qb,
        getMany: async () => hooks.filter((h) => qb.clinicIds.includes(h.vetClinicId) && h.isActive !== false),
      };
      return qb;
    }),
  };
  const deliveryRepo = {
    create: jest.fn((v) => ({ id: `delivery-${saved.length + 1}`, createdAt: new Date(), ...v })),
    save: jest.fn(async (v: ClinicWebhookDelivery) => {
      if (!saved.includes(v)) saved.push(v);
      return v;
    }),
    find: jest.fn(async () => saved),
  };
  const appointmentRepo = { find: jest.fn(async () => appointments) };
  const service = new ClinicWebhooksService(webhookRepo as any, deliveryRepo as any, appointmentRepo as any);
  const sleeps: number[] = [];
  service.sleep = jest.fn(async (ms: number) => {
    sleeps.push(ms);
  });
  return { service, saved, sleeps, webhookRepo };
}

const hook = (overrides: Partial<ClinicWebhook> = {}): Partial<ClinicWebhook> => ({
  id: 'hook-1',
  vetClinicId: CLINIC,
  url: 'https://clinic.example/hooks',
  events: ['appointment.created', 'appointment.cancelled'],
  secret: 'top-secret',
  isActive: true,
  ...overrides,
});

const flush = () => new Promise((resolve) => setImmediate(resolve));

describe('ClinicWebhooksService (#1648)', () => {
  it('registers a webhook for specific events and returns the signing secret once', async () => {
    const { service, webhookRepo } = makeService([]);
    const created = await service.register(CLINIC, { url: 'https://clinic.example/hooks', events: ['pet.shared'] });

    expect(created.secret).toMatch(/^[0-9a-f]{64}$/);
    expect(created.events).toEqual(['pet.shared']);
    expect(webhookRepo.save).toHaveBeenCalledWith(expect.objectContaining({ vetClinicId: CLINIC, secret: created.secret }));
  });

  it('delivers subscribed events with an HMAC-SHA256 signature', async () => {
    const { service, saved } = makeService([hook()]);
    const fetchMock = jest.fn().mockResolvedValue({ ok: true, status: 200 });
    service.fetchImpl = fetchMock as any;

    await service.onAppointmentCreated({
      appointmentId: 'appt-1',
      vetClinicId: CLINIC,
      petId: 'pet-1',
      scheduledDate: '2099-01-05T09:00:00.000Z',
      status: 'scheduled',
    });
    await flush();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://clinic.example/hooks');
    const body = init.body as string;
    const timestamp = init.headers[TIMESTAMP_HEADER];
    expect(init.headers[SIGNATURE_HEADER]).toBe(`sha256=${signWebhookPayload('top-secret', timestamp, body)}`);
    expect(init.headers['X-PetChain-Event']).toBe('appointment.created');
    expect(JSON.parse(body)).toEqual(expect.objectContaining({ event: 'appointment.created', data: expect.objectContaining({ appointmentId: 'appt-1' }) }));
    expect(saved[0]).toEqual(expect.objectContaining({ status: 'success', attempts: 1, responseCode: 200 }));
  });

  it('does not send events a webhook is not subscribed to', async () => {
    const { service } = makeService([hook({ events: ['appointment.cancelled'] })]);
    const fetchMock = jest.fn();
    service.fetchImpl = fetchMock as any;

    const deliveries = await service.dispatch([CLINIC], 'appointment.created', {});

    expect(deliveries).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('retries failed deliveries 3 times with exponential backoff, then marks them failed', async () => {
    const { service, sleeps } = makeService([hook()]);
    const fetchMock = jest.fn().mockResolvedValue({ ok: false, status: 503 });
    service.fetchImpl = fetchMock as any;
    const delivery: any = { id: 'd1', event: 'appointment.created', payload: { a: 1 }, attempts: 0 };

    const result = await service.deliver(hook() as ClinicWebhook, delivery);

    expect(WEBHOOK_MAX_RETRIES).toBe(3);
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(sleeps).toEqual([1000, 2000, 4000]);
    expect(result).toEqual(expect.objectContaining({ status: 'failed', attempts: 4, responseCode: 503, error: 'HTTP 503' }));
  });

  it('stops retrying once a retry succeeds and records the response code', async () => {
    const { service } = makeService([hook()]);
    const fetchMock = jest
      .fn()
      .mockRejectedValueOnce(new Error('ECONNREFUSED'))
      .mockResolvedValueOnce({ ok: true, status: 204 });
    service.fetchImpl = fetchMock as any;

    const result = await service.deliver(hook() as ClinicWebhook, { id: 'd2', event: 'pet.shared', payload: {}, attempts: 0 } as any);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result).toEqual(expect.objectContaining({ status: 'success', attempts: 2, responseCode: 204, error: null }));
    expect(result.deliveredAt).toBeInstanceOf(Date);
  });

  it('routes pet.shared and medical_record.created to clinics the pet has appointments with', async () => {
    const other = '22222222-2222-4222-8222-222222222222';
    const { service } = makeService(
      [hook({ events: ['pet.shared', 'medical_record.created'] }), hook({ id: 'hook-2', vetClinicId: other, events: ['pet.shared'] })],
      [{ vetClinicId: CLINIC }],
    );
    service.fetchImpl = jest.fn().mockResolvedValue({ ok: true, status: 200 }) as any;
    const spy = jest.spyOn(service, 'dispatch');

    await service.onPetShared({ petId: 'pet-1', sharedWithUserId: 'u2', canEdit: false });
    await service.onMedicalRecordCreated({ medicalRecordId: 'r1', petId: 'pet-1', recordType: 'checkup', visitDate: '2099-01-01' });
    await flush();

    expect(spy).toHaveBeenNthCalledWith(1, [CLINIC], 'pet.shared', expect.anything());
    expect(spy).toHaveBeenNthCalledWith(2, [CLINIC], 'medical_record.created', expect.anything());
    expect(service.fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('exposes a delivery log with status, timestamp and response code', async () => {
    const { service } = makeService([hook()]);
    service.fetchImpl = jest.fn().mockResolvedValue({ ok: true, status: 200 }) as any;
    await service.dispatch([CLINIC], 'appointment.cancelled', { appointmentId: 'a1' });
    await flush();

    const log = await service.listDeliveries(CLINIC);

    expect(log[0]).toEqual(
      expect.objectContaining({ event: 'appointment.cancelled', status: 'success', responseCode: 200, createdAt: expect.any(Date) }),
    );
    expect(log[0]).not.toHaveProperty('payload');
  });
});

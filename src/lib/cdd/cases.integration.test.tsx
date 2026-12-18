import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { db } from '@/lib/db'
import { parseTsfaFirstSchedule } from '@/lib/screening/sg-tsfa'
import { parseUnConsolidated } from '@/lib/screening/un-list'
import { notificationScope } from '@/lib/auth'
import {
  caseForAgent, caseCounts, caseForClient, decideCandidate, partyChecks, sendDueReminders, verifyTenancyParties, particularsStillWanted, requestParticulars, rescreen, startDeal,
  submitOwnParticulars, submitParticularsInPerson, type Particulars,
} from './cases'
import { addendumHash } from '@/lib/addenda'
import { renderToBuffer } from '@react-pdf/renderer'
import { clientChecksLeft } from '@/lib/plan'
import { pdfPageTexts } from '@/lib/report-pdf/pdf-text'
import { CddRecordDocument, cddRecordModel } from './record-pdf'
import { approveHighRiskCase, assessRisk, completeCase, completedRecord, confirmIdSighted, recordOngoingEaReview, requestCorrection } from './review'

const tag = randomUUID().slice(0, 8)
const people: string[] = []
const tenancies: string[] = []
const properties: string[] = []
const agencies: string[] = []
const fixture = (name: string) => readFileSync(new URL(`../screening/fixtures/${name}`, import.meta.url), 'utf8')

async function person(name: string) {
  const created = await db.stakeholder.create({ data: { name: `${name} ${tag}`, email: `${name.toLowerCase().replace(/\W/g, '')}-${tag}@example.test` } })
  people.push(created.id)
  return created
}

const ordinary: Particulars = {
  kind: 'INDIVIDUAL', legalName: 'Tan Wei Ming', idType: 'NRIC', idNumber: 's 1234567d',
  nationality: 'Singapore', dateOfBirth: '1985-04-12', address: '1 Orchard Road', pepDeclared: false,
}

/// Dilisense, as it answers: a politically exposed person for one name, nothing otherwise.
const realFetch = globalThis.fetch
const dilisense = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
  // Only Dilisense is answered here; the PDF renderer loads its layout engine by fetch.
  if (!String(url).startsWith('https://api.dilisense.com/')) return realFetch(url, init)
  const name = new URL(String(url)).searchParams.get('names')
  const found_records = name === 'Lawrence Wong'
    ? [{ id: 'pep-1', source_type: 'PEP', pep_type: 'POLITICIAN', name: 'Lawrence Wong', date_of_birth: ['18/12/1972'], citizenship: ['SG'], positions: ['Prime Minister of Singapore'] }]
    : []
  return Response.json({ timestamp: '2026-10-31T01:00:00Z', total_hits: found_records.length, found_records })
})

beforeAll(async () => {
  vi.stubEnv('KIVILO_CLIENT_CHECKS_ENABLED', 'true')
  vi.stubEnv('DILISENSE_API_KEY', 'test-key')
  vi.stubGlobal('fetch', dilisense)
  await db.dilisenseCache.deleteMany()
  await db.sanctionsList.deleteMany()
  for (const [source, list] of [
    ['UN', parseUnConsolidated(fixture('un-consolidated-sample.xml'))],
    ['SG', parseTsfaFirstSchedule(fixture('sg-tsfa-first-schedule.html'))],
  ] as const) {
    await db.sanctionsList.create({
      data: { source, checksum: `${source}-${tag}`, publishedAt: list.generatedAt, entryCount: list.entries.length, entries: list.entries },
    })
  }
})

afterAll(async () => {
  const cases = await db.cddCase.findMany({ where: { OR: [{ agentId: { in: people } }, { clientId: { in: people } }] }, select: { id: true } })
  const ids = cases.map((found) => found.id)
  await db.screeningCandidate.deleteMany({ where: { run: { caseId: { in: ids } } } })
  await db.screeningRun.deleteMany({ where: { caseId: { in: ids } } })
  await db.cddEvent.deleteMany({ where: { caseId: { in: ids } } })
  await db.notification.deleteMany({ where: { kind: 'CDD_REQUEST', recipientId: { in: people } } })
  await db.cddRiskAssessment.deleteMany({ where: { caseId: { in: ids } } })
  await db.cddBeneficialOwner.deleteMany({ where: { caseId: { in: ids } } })
  await db.cddParticulars.deleteMany({ where: { caseId: { in: ids } } })
  await db.cddCase.deleteMany({ where: { id: { in: ids } } })
  await db.dilisenseCache.deleteMany()
  await db.sanctionsList.deleteMany()
  await db.tenancy.deleteMany({ where: { id: { in: tenancies } } })
  await db.property.deleteMany({ where: { id: { in: properties } } })
  await db.agencyMembership.deleteMany({ where: { agencyId: { in: agencies } } })
  await db.agency.deleteMany({ where: { id: { in: agencies } } })
  const clients = await db.stakeholder.findMany({ where: { email: { endsWith: `-${tag}@example.test` } }, select: { id: true } })
  await db.stakeholder.deleteMany({ where: { id: { in: [...people, ...clients.map((client) => client.id)] } } })
})

describe('due diligence cases', () => {
  it('starts a deal before any tenancy, reusing the client on file by email', async () => {
    const agent = await person('Agent One')
    const landlord = await person('Landlord One')
    const started = await startDeal(agent.id, { clientName: 'Someone else', clientEmail: landlord.email!.toUpperCase(), clientRole: 'LANDLORD' })
    expect(started).toMatchObject({ agentId: agent.id, clientId: landlord.id, tenancyId: null, status: 'WAITING_FOR_CLIENT' })
  })

  it('answers another agent exactly as it answers a missing case', async () => {
    const agent = await person('Agent Two')
    const stranger = await person('Stranger Two')
    const started = await startDeal(agent.id, { clientName: 'Client Two', clientRole: 'TENANT' })
    await expect(caseForAgent(started.id, stranger.id)).rejects.toThrow('Case not found')
    await expect(caseForAgent('missing', stranger.id)).rejects.toThrow('Case not found')
  })

  it('takes the client’s own particulars once, encrypted, and tells them only that it arrived', async () => {
    const agent = await person('Agent Three')
    const client = await person('Client Three')
    const started = await startDeal(agent.id, { clientName: client.name, clientEmail: client.email, clientRole: 'LANDLORD' })
    await expect(submitOwnParticulars(started.id, agent.id, ordinary)).rejects.toThrow('Case not found')
    expect(await submitOwnParticulars(started.id, client.id, ordinary)).toEqual({ submitted: true })
    await expect(submitOwnParticulars(started.id, client.id, ordinary)).rejects.toThrow('Case not found')

    const stored = await db.cddParticulars.findUniqueOrThrow({ where: { caseId: started.id } })
    expect(stored.idNumberEncrypted).not.toContain('1234567')
    const view = await caseForAgent(started.id, agent.id)
    expect(view.status).toBe('NEEDS_REVIEW')
    expect(view.particulars).toMatchObject({ idNumber: '*****567D', submittedInPerson: false, idSighted: false })
    expect(view.screeningRuns).toHaveLength(1)
    expect(view.screeningRuns[0].candidates).toEqual([])
    expect((view.screeningRuns[0].listVersions as { source: string }[]).map((version) => version.source)).toEqual(['UN', 'SG', 'PEP'])
  })

  it('never shows the client a match, a status or a decision', async () => {
    const agent = await person('Agent Four')
    const client = await person('Client Four')
    const started = await startDeal(agent.id, { clientName: client.name, clientEmail: client.email, clientRole: 'TENANT' })
    await submitOwnParticulars(started.id, client.id, { ...ordinary, legalName: 'Mohamad Latiff bin Rahim', dateOfBirth: '1983-08-23' })
    const view = await caseForAgent(started.id, agent.id)
    const [candidate] = view.screeningRuns[0].candidates
    expect(candidate).toMatchObject({ source: 'SG', reference: 'TSFA First Schedule 2(zw)', decision: null })

    const seen = JSON.stringify(await caseForClient(started.id, client.id))
    // The agent's identity and when they sent it; nothing about what happened after.
    expect(Object.keys(JSON.parse(seen)).sort()).toEqual([
      'agencyLicence', 'agencyName', 'agentName', 'ceaRegistration', 'clientRole', 'correction', 'id', 'logoPath',
      'property', 'reference', 'submitted', 'submittedAt',
    ])
    expect(JSON.parse(seen)).toMatchObject({ id: started.id, agentName: agent.name, clientRole: 'TENANT', submitted: true })
    for (const word of ['NEEDS_REVIEW', 'TSFA', 'Latiff', 'match', 'screen']) expect(seen).not.toContain(word)
  })

  it('records the agent’s reasoned, final decision, and escalates a confirmed match', async () => {
    const agent = await person('Agent Five')
    const started = await startDeal(agent.id, { clientName: 'Walk-in Five', clientRole: 'LANDLORD' })
    await submitParticularsInPerson(started.id, agent.id, { ...ordinary, legalName: 'Tan Jun Jie', idNumber: 'T0712345G', dateOfBirth: '2007-03-19' })
    const [candidate] = (await caseForAgent(started.id, agent.id)).screeningRuns[0].candidates
    await expect(decideCandidate(candidate.id, agent.id, 'NOT_A_MATCH', '  ')).rejects.toThrow('reason')
    await decideCandidate(candidate.id, agent.id, 'CONFIRMED_MATCH', 'Same name and date of birth as the designation')
    await expect(decideCandidate(candidate.id, agent.id, 'NOT_A_MATCH', 'Changed my mind')).rejects.toThrow('This deal is escalated and cannot continue here')
    const view = await caseForAgent(started.id, agent.id)
    expect(view.status).toBe('ESCALATED')
    expect(view.particulars).toMatchObject({ submittedInPerson: true, idSighted: true })
  })

  it('keeps a submission when screening cannot run, and lets the agent retry', async () => {
    const agent = await person('Agent Six')
    const client = await person('Client Six')
    const started = await startDeal(agent.id, { clientName: client.name, clientEmail: client.email, clientRole: 'LANDLORD' })
    const lists = await db.sanctionsList.findMany()
    await db.sanctionsList.deleteMany()
    try {
      expect(await submitOwnParticulars(started.id, client.id, ordinary)).toEqual({ submitted: true })
      const view = await caseForAgent(started.id, agent.id)
      expect(view).toMatchObject({ status: 'NEEDS_REVIEW', screeningRuns: [] })
      expect(await db.cddEvent.count({ where: { caseId: started.id, kind: 'SCREENING_FAILED' } })).toBe(1)
    } finally {
      await db.sanctionsList.createMany({
        data: lists.map((list) => ({
          source: list.source, checksum: list.checksum, publishedAt: list.publishedAt, entryCount: list.entryCount,
          entries: list.entries as object, fetchedAt: list.fetchedAt,
        })),
      })
      await db.errorEvent.deleteMany({ where: { context: 'cdd-screening', path: `/cdd/${started.id}` } })
    }
    await rescreen(started.id, agent.id)
    expect((await caseForAgent(started.id, agent.id)).screeningRuns).toHaveLength(1)
  })

  it('asks the client by email, once per ten minutes, until their particulars are in', async () => {
    const agent = await person('Agent Seven')
    const client = await person('Client Seven')
    const started = await startDeal(agent.id, { clientName: client.name, clientEmail: client.email, clientRole: 'LANDLORD' })
    const first = await requestParticulars(started.id, agent.id)
    expect(first).toEqual({ path: `/cdd/${started.id}?email=${encodeURIComponent(client.email!)}`, emailed: true })
    expect((await requestParticulars(started.id, agent.id)).emailed).toBe(false)

    const [request] = await db.notification.findMany({ where: { kind: 'CDD_REQUEST', recipientId: client.id } })
    expect(request).toMatchObject({ href: `/cdd/${started.id}`, title: expect.stringContaining(agent.name) })
    expect(await db.notification.count({ where: { id: request.id, ...notificationScope(client.id) } })).toBe(1)
    expect(await particularsStillWanted(started.id)).toBe(true)

    await submitOwnParticulars(started.id, client.id, ordinary)
    expect(await particularsStillWanted(started.id)).toBe(false)
    await expect(requestParticulars(started.id, agent.id)).rejects.toThrow('already sent')
    const stranger = await person('Stranger Seven')
    await expect(requestParticulars(started.id, stranger.id)).rejects.toThrow('Case not found')
  })

  it('returns a copyable link without emailing a client who has no address on file', async () => {
    const agent = await person('Agent Eight')
    const started = await startDeal(agent.id, { clientName: 'No Email Eight', clientRole: 'TENANT' })
    expect(await requestParticulars(started.id, agent.id)).toEqual({ path: `/cdd/${started.id}`, emailed: false })
    expect(await db.notification.count({ where: { kind: 'CDD_REQUEST', href: `/cdd/${started.id}` } })).toBe(0)
  })
})

describe('reviewing a case', () => {
  const clear = { pep: false, highRiskCountry: false, cash: false, actingForAnother: false, unusual: false }

  it('takes the steps in order, then locks the record under a recomputable fingerprint', async () => {
    const agent = await person('Agent Review')
    const client = await person('Client Review')
    const started = await startDeal(agent.id, { clientName: client.name, clientEmail: client.email, clientRole: 'TENANT' })
    await expect(confirmIdSighted(started.id, agent.id)).rejects.toThrow('The client has not sent their particulars yet')
    // Shares a name with the listed Mohamad Latiff bin Rahim, so there is a match to decide.
    await submitOwnParticulars(started.id, client.id, { ...ordinary, legalName: 'Mohamad Latiff bin Rahim', dateOfBirth: '1990-01-01' })

    await expect(assessRisk(started.id, agent.id, clear)).rejects.toThrow('Check the client’s ID first')
    await confirmIdSighted(started.id, agent.id)
    await expect(assessRisk(started.id, agent.id, clear)).rejects.toThrow('Decide every possible match first')
    const [candidate] = (await caseForAgent(started.id, agent.id)).screeningRuns[0].candidates
    await decideCandidate(candidate.id, agent.id, 'NOT_A_MATCH', 'Born 1990, the listed person 1983')
    await expect(completeCase(started.id, agent.id)).rejects.toThrow('Assess the client’s risk first')

    await expect(assessRisk(started.id, agent.id, { ...clear, cash: true })).rejects.toThrow('Record where the client’s funds come from')
    await assessRisk(started.id, agent.id, { ...clear, cash: true }, 'Salary, DBS payslips seen')
    await expect(completeCase(started.id, agent.id)).rejects.toThrow(
      'A higher-risk case requires prior approval from a designated officer before completion',
    )
    const approval = await approveHighRiskCase(started.id, agent.id)
    expect(approval).toMatchObject({ approved: true, approvedById: agent.id, soleProprietor: true })
    const { contentHash } = await completeCase(started.id, agent.id)

    const view = await caseForAgent(started.id, agent.id)
    expect(view).toMatchObject({
      status: 'COMPLETE',
      riskLevel: 'HIGHER',
      contentHash,
      riskAssessment: { level: 'HIGHER', approvedById: agent.id },
    })
    expect(view.reference).toMatch(/^DD-[0-9A-F]{8}$/)
    expect(addendumHash(await completedRecord(db, started.id, agent.id))).toBe(contentHash)

    for (const step of [
      () => confirmIdSighted(started.id, agent.id),
      () => assessRisk(started.id, agent.id, clear),
      () => completeCase(started.id, agent.id),
      () => rescreen(started.id, agent.id),
    ]) await expect(step()).rejects.toThrow('This due diligence is complete and locked')
  })

  it('refuses another agent every step, as a missing case', async () => {
    const agent = await person('Agent Owner')
    const stranger = await person('Agent Stranger')
    const started = await startDeal(agent.id, { clientName: 'Walk-in Six', clientRole: 'LANDLORD' })
    await submitParticularsInPerson(started.id, agent.id, ordinary)
    for (const step of [
      () => confirmIdSighted(started.id, stranger.id),
      () => assessRisk(started.id, stranger.id, clear),
      () => completeCase(started.id, stranger.id),
    ]) await expect(step()).rejects.toThrow('Case not found')
  })

  it('blocks review of particulars that fail a newer rule until the client corrects them', async () => {
    const agent = await person('Agent Correct')
    const client = await person('Client Correct')
    const started = await startDeal(agent.id, { clientName: client.name, clientEmail: client.email, clientRole: 'TENANT' })
    await submitOwnParticulars(started.id, client.id, ordinary)
    // As a row accepted before nationality came from a list.
    await db.cddParticulars.update({ where: { caseId: started.id }, data: { nationality: 'Singaporean' } })

    const view = await caseForAgent(started.id, agent.id)
    expect(view.particularsProblem).toEqual({ field: 'nationality', message: 'Choose the nationality from the list' })
    await expect(confirmIdSighted(started.id, agent.id)).rejects.toThrow('The particulars need correcting first')
    const before = await db.cddParticulars.findUniqueOrThrow({ where: { caseId: started.id } })

    await requestCorrection(started.id, agent.id)
    expect(await db.cddParticulars.findUnique({ where: { caseId: started.id } })).toBeNull()
    expect((await caseForAgent(started.id, agent.id)).status).toBe('WAITING_FOR_CLIENT')
    const rejected = await db.cddEvent.findFirstOrThrow({ where: { caseId: started.id, kind: 'PARTICULARS_REJECTED' } })
    expect(rejected.detail).toMatchObject({ reason: 'Choose the nationality from the list', particulars: { idNumberEncrypted: before.idNumberEncrypted } })
    expect(await caseForClient(started.id, client.id)).toMatchObject({ submitted: false, correction: 'Choose the nationality from the list' })

    await submitOwnParticulars(started.id, client.id, ordinary)
    expect((await caseForAgent(started.id, agent.id)).particularsProblem).toBeNull()
    expect(await caseForClient(started.id, client.id)).toMatchObject({ submitted: true, correction: null })
  })

  it('asks for a reason to reject particulars that pass every rule', async () => {
    const agent = await person('Agent Mismatch')
    const started = await startDeal(agent.id, { clientName: 'Walk-in Seven', clientRole: 'LANDLORD' })
    await submitParticularsInPerson(started.id, agent.id, ordinary)
    await expect(requestCorrection(started.id, agent.id, ' ')).rejects.toThrow('Say what does not match the original ID')
    expect(await requestCorrection(started.id, agent.id, 'Address differs from the NRIC')).toEqual({ reason: 'Address differs from the NRIC' })
  })

  it('checks politically exposed persons with the lists, and a confirmed one raises the risk, not the alarm', async () => {
    const agent = await person('Agent Pep')
    const started = await startDeal(agent.id, { clientName: 'Walk-in Eight', clientRole: 'LANDLORD' })
    await submitParticularsInPerson(started.id, agent.id, { ...ordinary, legalName: 'Lawrence Wong', dateOfBirth: '1972-12-18' })
    const [run] = (await caseForAgent(started.id, agent.id)).screeningRuns
    expect(run.provider).toBe('kivilo-lists+dilisense')
    expect(run.listVersions).toEqual(expect.arrayContaining([expect.objectContaining({ source: 'PEP', fetchedAt: '2026-10-31T01:00:00Z' })]))
    const pep = run.candidates.find((candidate) => candidate.source === 'PEP')!
    expect(pep).toMatchObject({ reference: 'Dilisense pep-1', matchedName: 'Lawrence Wong', details: { positions: ['Prime Minister of Singapore'] } })
    const checked = new URL(String(dilisense.mock.calls.findLast(([url]) => String(url).includes('dilisense'))![0])).searchParams
    expect([checked.get('names'), checked.get('dob')]).toEqual(['Lawrence Wong', '18/12/1972'])

    await decideCandidate(pep.id, agent.id, 'CONFIRMED_MATCH', 'Same person: the Prime Minister')
    expect((await caseForAgent(started.id, agent.id)).status).toBe('NEEDS_REVIEW')
    const clear = { pep: false, highRiskCountry: false, cash: false, actingForAnother: false, unusual: false }
    await expect(assessRisk(started.id, agent.id, clear)).rejects.toThrow('You confirmed the client is a politically exposed person')
    await assessRisk(started.id, agent.id, { ...clear, pep: true }, 'Ministerial salary')
    expect((await caseForAgent(started.id, agent.id)).riskLevel).toBe('HIGHER')
  })

  it('records a failed screening when the PEP check cannot be reached, and screens on retry', async () => {
    await db.dilisenseCache.deleteMany()
    const agent = await person('Agent Down')
    const started = await startDeal(agent.id, { clientName: 'Walk-in Nine', clientRole: 'TENANT' })
    dilisense.mockImplementationOnce(async () => new Response('busy', { status: 503 }))
    await submitParticularsInPerson(started.id, agent.id, ordinary)
    expect((await caseForAgent(started.id, agent.id)).screeningRuns).toEqual([])
    expect(await db.cddEvent.count({ where: { caseId: started.id, kind: 'SCREENING_FAILED' } })).toBe(1)
    await rescreen(started.id, agent.id)
    expect((await caseForAgent(started.id, agent.id)).screeningRuns).toHaveLength(1)
  })

  it('prints a completed case as an official CEA submission receipt that verifies its own fingerprint with full ID while API stays masked', async () => {
    const agent = await person('Agent Receipt')
    const started = await startDeal(agent.id, { clientName: 'Walk-in Ten', clientRole: 'TENANT' })
    await expect(cddRecordModel(started.id, agent.id)).rejects.toThrow('Only a completed due diligence has a record to download')
    await submitParticularsInPerson(started.id, agent.id, ordinary)
    const clear = { pep: false, highRiskCountry: false, cash: false, actingForAnother: false, unusual: false }
    await assessRisk(started.id, agent.id, clear)
    const { contentHash } = await completeCase(started.id, agent.id)

    // API view keeps the NRIC masked; official CEA compliance PDF prints the full NRIC.
    const apiView = await caseForAgent(started.id, agent.id)
    expect(apiView.particulars?.idNumber).toBe('*****567D')
    expect(JSON.stringify(apiView)).not.toContain('S1234567D')

    const model = await cddRecordModel(started.id, agent.id)
    expect(model).toMatchObject({ contentHash, verified: true, clientRole: 'Tenant' })
    const text = (await pdfPageTexts(await renderToBuffer(<CddRecordDocument model={model} />))).join(' ')
    for (const expected of [
      'Customer due diligence record', model.reference, 'Tan Wei Ming', 'NRIC S1234567D', 'Original document seen by',
      'UN Security Council Consolidated List', 'Politically exposed persons, Dilisense', 'No possible match on any source',
      'Standard risk', 'Completed and locked', contentHash, 'it matches, so nothing has changed since completion',
    ]) expect(text, expected).toContain(expected)
    expect(text).not.toContain('*****567D')

    // A row changed after completion is caught by the receipt itself.
    await db.cddParticulars.update({ where: { caseId: started.id }, data: { address: '2 Orchard Road' } })
    expect((await cddRecordModel(started.id, agent.id)).verified).toBe(false)
    await expect(cddRecordModel(started.id, (await person('Agent Outsider')).id)).rejects.toThrow('Case not found')
  })

  it('starts both parties’ checks from a tenancy once, as the people already on it, and reports them per party', async () => {
    const agent = await person('Agent Tenancy')
    const landlord = await person('Landlord Tenancy')
    const tenant = await db.stakeholder.create({ data: { name: `Tenant without email ${tag}` } })
    people.push(tenant.id)
    const property = await db.property.create({ data: { line1: '8 Jalan Kayu', postalCode: '799487', type: 'HDB' } })
    properties.push(property.id)
    const tenancy = await db.tenancy.create({
      data: {
        propertyId: property.id, landlordId: landlord.id, tenantId: tenant.id, agentId: agent.id,
        startDate: new Date('2026-11-01'), endDate: new Date('2027-10-31'), monthlyRent: 3000, deposit: 6000,
      },
    })
    tenancies.push(tenancy.id)

    await expect(verifyTenancyParties((await person('Agent Elsewhere')).id, tenancy.id)).rejects.toThrow('Tenancy not found')
    const started = await verifyTenancyParties(agent.id, tenancy.id)
    expect(started.map((each) => each.role)).toEqual(['LANDLORD', 'TENANT'])
    expect(await verifyTenancyParties(agent.id, tenancy.id)).toEqual([])

    const cases = await db.cddCase.findMany({ where: { tenancyId: tenancy.id }, orderBy: { clientRole: 'asc' } })
    expect(cases.map((found) => [found.clientRole, found.clientId, found.propertyId])).toEqual([
      ['LANDLORD', landlord.id, property.id],
      ['TENANT', tenant.id, property.id],
    ])
    const checks = (await partyChecks([tenancy.id], agent.id)).get(tenancy.id)!
    // Emailed where there is an address; the tenant has none, so the agent shares the link.
    expect(checks.landlord).toMatchObject({ status: 'WAITING_FOR_CLIENT', requestedAt: expect.any(Date) })
    expect(checks.tenant).toMatchObject({ status: 'WAITING_FOR_CLIENT', requestedAt: null })
    expect((await partyChecks([tenancy.id], (await person('Agent Nosy')).id)).get(tenancy.id)).toEqual({ landlord: null, tenant: null })
  })

  it('reminds a client who has not answered a day later, again two days after, then stops', async () => {
    const agent = await person('Agent Remind')
    const client = await person('Client Remind')
    const walkIn = await startDeal(agent.id, { clientName: 'Walk-in Eleven', clientRole: 'LANDLORD' })
    const started = await startDeal(agent.id, { clientName: client.name, clientEmail: client.email, clientRole: 'TENANT' })
    const hours = (n: number) => new Date(Date.now() + n * 60 * 60 * 1000)
    const ours = async (at: Date) => (await sendDueReminders(at)).filter((id) => id === started.id || id === walkIn.id)

    expect(await ours(hours(30)), 'never asked yet').toEqual([])
    await requestParticulars(started.id, agent.id)
    expect(await ours(hours(23))).toEqual([])
    expect(await ours(hours(25))).toEqual([started.id])
    expect(await ours(hours(26)), 'the next one counts from this reminder').toEqual([])
    expect(await ours(hours(25 + 49))).toEqual([started.id])
    expect(await ours(hours(500)), 'two reminders, then none').toEqual([])

    const notices = await db.notification.findMany({ where: { recipientId: client.id, kind: 'CDD_REQUEST' }, orderBy: { createdAt: 'asc' } })
    expect(notices.map((notice) => notice.title.startsWith('Reminder: '))).toEqual([false, true, true])
    expect(await caseCounts(agent.id)).toEqual({ needsYou: 0, waiting: 2 })
  })

  it('lets a Free agent start three client checks, a two-party start only with room for both, and Pro without limit', async () => {
    const agent = await person('Agent Free')
    for (const n of [1, 2]) await startDeal(agent.id, { clientName: `Walk-in Free ${n}`, clientRole: 'TENANT' })
    expect(await clientChecksLeft(agent)).toBe(1)

    const property = await db.property.create({ data: { line1: '1 Free Road', postalCode: '123456', type: 'HDB' } })
    properties.push(property.id)
    const tenancy = await db.tenancy.create({
      data: {
        propertyId: property.id, landlordId: (await person('Landlord Free')).id, tenantId: (await person('Tenant Free')).id,
        agentId: agent.id, startDate: new Date('2026-11-01'), endDate: new Date('2027-10-31'), monthlyRent: 2000, deposit: 4000,
      },
    })
    tenancies.push(tenancy.id)
    await expect(verifyTenancyParties(agent.id, tenancy.id)).rejects.toThrow('Client check limit reached')
    expect(await db.cddCase.count({ where: { tenancyId: tenancy.id } }), 'nothing half-started').toBe(0)
    expect(await verifyTenancyParties(agent.id, tenancy.id, ['TENANT'])).toHaveLength(1)
    await expect(startDeal(agent.id, { clientName: 'Walk-in Free 4', clientRole: 'TENANT' })).rejects.toThrow('Client check limit reached')

    await db.subscription.create({ data: { stakeholderId: agent.id, plan: 'PRO', seats: 1, status: 'comped' } })
    expect(await clientChecksLeft(agent)).toBeNull()
    expect(await verifyTenancyParties(agent.id, tenancy.id)).toHaveLength(1)
    await startDeal(agent.id, { clientName: 'Walk-in Pro', clientRole: 'TENANT' })
  })

  it('strips forged approval in assessRisk, clears approval on downgrade, enforces agency approval, and masks onBehalfOf registrationNumber', async () => {
    const owner = await person('Agency Owner Hard')
    const agent = await person('Agency Agent Hard')
    const landlord = await person('Agency Landlord Hard')
    const tenant = await person('Agency Tenant Hard')
    const agency = await db.agency.create({ data: { name: `Hardening Agency ${tag}` } })
    agencies.push(agency.id)
    await db.agencyMembership.createMany({
      data: [
        { agencyId: agency.id, stakeholderId: owner.id, role: 'OWNER', status: 'ACTIVE' },
        { agencyId: agency.id, stakeholderId: agent.id, role: 'AGENT', status: 'ACTIVE' },
      ],
    })
    const property = await db.property.create({ data: { line1: '20 Hardening Way', postalCode: '123457', type: 'PRIVATE_NON_LANDED', agencyId: agency.id } })
    properties.push(property.id)
    const tenancy = await db.tenancy.create({
      data: {
        propertyId: property.id,
        agencyId: agency.id,
        landlordId: landlord.id,
        tenantId: tenant.id,
        agentId: agent.id,
        startDate: new Date('2026-11-01'),
        endDate: new Date('2027-10-31'),
        monthlyRent: 4000,
        deposit: 8000,
      },
    })
    tenancies.push(tenancy.id)

    const started = await startDeal(agent.id, {
      clientName: tenant.name,
      clientEmail: tenant.email,
      clientRole: 'TENANT',
      tenancyId: tenancy.id,
    })
    await submitParticularsInPerson(started.id, agent.id, {
      ...ordinary,
      actingCapacity: 'ON_BEHALF_OF_ENTITY',
      onBehalfOfDetails: {
        authorised: true,
        entityName: 'Proxy Corp Pte Ltd',
        registrationNumber: '201912345K',
      },
    })

    // Registration number on onBehalfOfDetails must never be stored in plaintext, is encrypted at rest, and is stripped from API JSON.
    const storedPart = await db.cddParticulars.findUniqueOrThrow({ where: { caseId: started.id } })
    const storedObo = storedPart.onBehalfOfDetails as Record<string, unknown>
    expect(storedObo.registrationNumber).toBeUndefined()
    expect(typeof storedObo.registrationNumberEncrypted).toBe('string')
    expect(String(storedObo.registrationNumberEncrypted)).not.toContain('201912345K')
    expect(storedObo.registrationNumberLast4).toBe('345K')
    expect(storedObo.registrationNumberMasked).toBe('*****345K')
    const apiView = await caseForAgent(started.id, agent.id)
    const apiObo = apiView.particulars?.onBehalfOfDetails as Record<string, unknown>
    expect(apiObo.registrationNumberEncrypted).toBeUndefined()
    expect(apiObo.registrationNumberMasked).toBe('*****345K')
    expect(JSON.stringify(apiView)).not.toContain('201912345K')

    // Client-supplied enhancedDetails.approval must be stripped defensively even if cast past Zod.
    const forgedEnhanced = {
      transactionPurpose: 'OWN_STAY' as const,
      approval: {
        approved: true,
        approverId: owner.id,
        approverName: owner.name,
        approvedAt: new Date().toISOString(),
        alignsWithResRecommendation: true,
        separationOfDutiesWarning: false,
      },
    }
    await assessRisk(started.id, agent.id, { ...clear, cash: true }, 'Personal Savings', {
      enhancedDetails: forgedEnhanced,
    })
    const afterForge = await db.cddRiskAssessment.findUniqueOrThrow({ where: { caseId: started.id } })
    expect(afterForge.approvedById).toBeNull()
    expect((afterForge.enhancedDetails as Record<string, unknown>)?.approval).toBeUndefined()

    // Ordinary agency agent cannot self-approve an agency case; owner can.
    await expect(approveHighRiskCase(started.id, agent.id)).rejects.toThrow(
      'Only an agency owner or manager can approve higher-risk cases',
    )
    await expect(
      approveHighRiskCase(started.id, owner.id, { approverSignatureDataUrl: 'data:image/png;base64,AAAAAAAAAAAAAAAA' }),
    ).rejects.toThrow('Signature must be a PNG image data URL')
    await approveHighRiskCase(started.id, owner.id, { designation: 'KEO' })

    // Re-assessing as HIGHER invalidates prior approval, bumps assessmentRevision, and logs RISK_APPROVAL_RESET.
    await assessRisk(started.id, agent.id, { ...clear, cash: true }, 'Personal Savings', {
      enhancedDetails: { transactionPurpose: 'INVESTMENT', resRecommendation: 'NOT_RECOMMENDED' },
    })
    const invalidated = await db.cddRiskAssessment.findUniqueOrThrow({ where: { caseId: started.id } })
    expect(invalidated.approvedById).toBeNull()
    expect(invalidated.approvedAt).toBeNull()
    expect(invalidated.assessmentRevision).toBe(2)
    expect((invalidated.enhancedDetails as Record<string, unknown>)?.approval).toBeUndefined()
    expect(await db.cddEvent.count({ where: { caseId: started.id, kind: 'RISK_APPROVAL_RESET' } })).toBe(1)

    // Reassessed case (revision 2) rejects omitting expectedAssessmentRevision.
    await expect(approveHighRiskCase(started.id, owner.id, { approved: true })).rejects.toThrow(
      'This risk assessment was updated while you were reviewing it',
    )
    // Approving against RES NOT_RECOMMENDED requires a reason; refusing also requires a reason.
    await expect(
      approveHighRiskCase(started.id, owner.id, { approved: true, expectedAssessmentRevision: 2 }),
    ).rejects.toThrow('does not align with the RES recommendation')
    await expect(
      approveHighRiskCase(started.id, owner.id, { approved: false, expectedAssessmentRevision: 2 }),
    ).rejects.toThrow('Specify the reason when not approving')
    await approveHighRiskCase(started.id, owner.id, {
      approved: false,
      reason: 'Source of funds verification incomplete',
      expectedAssessmentRevision: 2,
    })

    // Ordinary agency agent cannot erase manager refusal by downgrading to STANDARD.
    await expect(assessRisk(started.id, agent.id, clear)).rejects.toThrow(
      'This higher-risk case was not approved by your designated officer',
    )
    // Agency owner can review and downgrade to STANDARD.
    await assessRisk(started.id, owner.id, clear)
    const downgraded = await db.cddRiskAssessment.findUniqueOrThrow({ where: { caseId: started.id } })
    expect(downgraded.approvedById).toBeNull()
    expect(downgraded.approvedAt).toBeNull()
    expect(downgraded.enhancedDetails).toBeNull()

    // Partial reassessment omitting redFlags must preserve stored redFlags and keep level HIGHER.
    await assessRisk(started.id, owner.id, clear, 'Salary', {
      redFlags: { indicators: { rf_23: true } },
    })
    await assessRisk(started.id, owner.id, clear, 'Salary updated')
    const afterPartial = await db.cddRiskAssessment.findUniqueOrThrow({ where: { caseId: started.id } })
    expect(afterPartial.level).toBe('HIGHER')
    expect((afterPartial.redFlags as { indicators?: Record<string, boolean> })?.indicators?.rf_23).toBe(true)

    // Ongoing EA review is restricted to owner/manager.
    await expect(
      recordOngoingEaReview(started.id, agent.id, { agreesWithRes: true, riskRatingAction: 'MAINTAINED' }),
    ).rejects.toThrow('Only an agency owner or manager')
    const eaReview = await recordOngoingEaReview(started.id, owner.id, {
      agreesWithRes: true,
      riskRatingAction: 'MAINTAINED',
      designation: 'KEO',
      expectedAssessmentRevision: afterPartial.assessmentRevision,
    })
    expect(eaReview.actorId).toBe(owner.id)

    // Reassigning the tenancy away from agent removes agent's access via cddCaseScope.
    const replacement = await person('Agency Replacement Hard')
    await db.agencyMembership.create({
      data: { agencyId: agency.id, stakeholderId: replacement.id, role: 'AGENT', status: 'ACTIVE' },
    })
    await db.tenancy.update({ where: { id: tenancy.id }, data: { agentId: replacement.id } })
    await expect(caseForAgent(started.id, agent.id)).rejects.toThrow('Case not found')
    expect((await caseForAgent(started.id, replacement.id)).id).toBe(started.id)
    expect((await caseForAgent(started.id, owner.id)).id).toBe(started.id)

    // Trashing the property hides the case from everyone in cddCaseScope.
    await db.property.update({ where: { id: property.id }, data: { trashedAt: new Date() } })
    await expect(caseForAgent(started.id, owner.id)).rejects.toThrow('Case not found')
    await expect(caseForAgent(started.id, replacement.id)).rejects.toThrow('Case not found')
  })

  it('enforces property, workspace, role and client matching on renewedFromCaseId and bypasses cache on rescreen', async () => {
    const agent = await person('Agent Renewal Hard')
    const clientA = await person('Client Renewal A')
    const clientB = await person('Client Renewal B')
    const propA = await db.property.create({ data: { line1: '10 Renewal Rd A', postalCode: '111111', type: 'PRIVATE_NON_LANDED' } })
    const propB = await db.property.create({ data: { line1: '20 Renewal Rd B', postalCode: '222222', type: 'PRIVATE_NON_LANDED' } })
    properties.push(propA.id, propB.id)
    const tenancyA = await db.tenancy.create({
      data: {
        propertyId: propA.id, landlordId: (await person('Landlord Renewal A')).id, tenantId: clientA.id,
        agentId: agent.id, startDate: new Date('2025-11-01'), endDate: new Date('2026-10-31'), monthlyRent: 3000, deposit: 6000,
      },
    })
    const tenancyB = await db.tenancy.create({
      data: {
        propertyId: propB.id, landlordId: (await person('Landlord Renewal B')).id, tenantId: clientA.id,
        agentId: agent.id, startDate: new Date('2026-11-01'), endDate: new Date('2027-10-31'), monthlyRent: 3000, deposit: 6000,
      },
    })
    tenancies.push(tenancyA.id, tenancyB.id)

    const prior = await startDeal(agent.id, {
      clientName: clientA.name,
      clientEmail: clientA.email,
      clientRole: 'TENANT',
      tenancyId: tenancyA.id,
    })
    await submitParticularsInPerson(prior.id, agent.id, { ...ordinary, legalName: 'Tan Cache Test', dateOfBirth: '1986-07-07' })

    // rescreen must bypass the 24h Dilisense cache and make a live HTTP call.
    const callsBeforeRescreen = dilisense.mock.calls.filter(([url]) => String(url).includes('Tan+Cache+Test')).length
    expect(callsBeforeRescreen).toBe(1)
    await rescreen(prior.id, agent.id)
    const callsAfterRescreen = dilisense.mock.calls.filter(([url]) => String(url).includes('Tan+Cache+Test')).length
    expect(callsAfterRescreen).toBe(2)

    await assessRisk(prior.id, agent.id, clear)
    await completeCase(prior.id, agent.id)

    // Mismatched property rejected.
    await expect(
      startDeal(agent.id, {
        clientName: clientA.name,
        clientEmail: clientA.email,
        clientRole: 'TENANT',
        tenancyId: tenancyB.id,
        renewedFromCaseId: prior.id,
      }),
    ).rejects.toThrow('different property')

    // Mismatched email against tenancy party rejected.
    await expect(
      startDeal(agent.id, {
        clientName: clientA.name,
        clientEmail: clientA.email,
        clientRole: 'LANDLORD',
        tenancyId: tenancyA.id,
        renewedFromCaseId: prior.id,
      }),
    ).rejects.toThrow('Client email must match the landlord on file for this tenancy')

    // Mismatched role rejected.
    await expect(
      startDeal(agent.id, {
        clientName: clientA.name,
        clientEmail: clientA.email,
        clientRole: 'LANDLORD',
        renewedFromCaseId: prior.id,
      }),
    ).rejects.toThrow('different party role')

    // Mismatched client rejected.
    await expect(
      startDeal(agent.id, {
        clientName: clientB.name,
        clientEmail: clientB.email,
        clientRole: 'TENANT',
        renewedFromCaseId: prior.id,
      }),
    ).rejects.toThrow('different client')

    // Mismatched workspace/agency rejected.
    const otherAgency = await db.agency.create({ data: { name: `Other Renewal Agency ${tag}` } })
    agencies.push(otherAgency.id)
    await db.agencyMembership.create({
      data: { agencyId: otherAgency.id, stakeholderId: agent.id, role: 'OWNER', status: 'ACTIVE' },
    })
    await expect(
      startDeal(agent.id, {
        clientName: clientA.name,
        clientEmail: clientA.email,
        clientRole: 'TENANT',
        agencyId: otherAgency.id,
        renewedFromCaseId: prior.id,
      }),
    ).rejects.toThrow('different team or workspace')

    // Matching renewal succeeds and bypasses 24h Dilisense cache on initial screening.
    const renewed = await startDeal(agent.id, {
      clientName: clientA.name,
      clientEmail: clientA.email,
      clientRole: 'TENANT',
      tenancyId: tenancyA.id,
      renewedFromCaseId: prior.id,
    })
    expect(renewed.renewedFromCaseId).toBe(prior.id)
    const callsBeforeRenewal = dilisense.mock.calls.filter(([url]) => String(url).includes('Tan+Cache+Test')).length
    await submitParticularsInPerson(renewed.id, agent.id, { ...ordinary, legalName: 'Tan Cache Test', dateOfBirth: '1986-07-07' })
    const callsAfterRenewal = dilisense.mock.calls.filter(([url]) => String(url).includes('Tan+Cache+Test')).length
    expect(callsAfterRenewal).toBe(callsBeforeRenewal + 1)
  })

  it('enforces declared PEP reconciliation, BO ordering/address/occupation, agency auto-binding, and frozen completion snapshots', async () => {
    const owner = await person('Agency Owner P0')
    const agent = await person('Agency Agent P0')
    const agency = await db.agency.create({ data: { name: `P0 Realty ${tag}` } })
    agencies.push(agency.id)
    await db.agencyMembership.createMany({
      data: [
        { agencyId: agency.id, stakeholderId: owner.id, role: 'OWNER', status: 'ACTIVE' },
        { agencyId: agency.id, stakeholderId: agent.id, role: 'AGENT', status: 'ACTIVE' },
      ],
    })
    await db.agentBranding.create({
      data: { stakeholderId: agent.id, agencyName: `P0 Realty ${tag}`, ceaRegistration: 'R011111A' },
    })
    await db.agentBranding.create({
      data: { stakeholderId: owner.id, agencyName: `P0 Realty ${tag}`, ceaRegistration: 'R022222B' },
    })

    // Ordinary agency agent omitting agencyId inherits their active agency unless personal: true.
    const teamCase = await startDeal(agent.id, { clientName: 'Entity Corp', clientRole: 'TENANT' })
    expect(teamCase.agencyId).toBe(agency.id)
    const personalCase = await startDeal(agent.id, { clientName: 'Personal Walk-in', clientRole: 'TENANT', personal: true })
    expect(personalCase.agencyId).toBeNull()

    // Submit entity with two BOs (second BO declares PEP) and verify ordinal, address, occupation, submissionSeq.
    await submitParticularsInPerson(teamCase.id, agent.id, {
      kind: 'ENTITY',
      entityDetails: {
        entityName: 'Alpha Ventures Pte Ltd',
        registrationNumber: '202012345K',
        registeredAddress: '10 Marina Boulevard, #10-01, Singapore 018983',
        incorporationDate: '2020-05-01',
        countryOfIncorporation: 'Singapore',
        businessActivity: 'Investment Holding',
        entityType: 'COMPANY',
        representativeAuthorised: true,
        representativeName: 'Lim First',
        seniorManagementAreBeneficialOwners: false,
        seniorManagement: [
          {
            designation: 'Managing Director',
            fullName: 'Lim First',
            idType: 'NRIC',
            idNumber: 'S8011223C',
            nationality: 'Singapore',
          },
        ],
      },
      beneficialOwners: [
        {
          legalName: 'Lim First',
          idType: 'NRIC',
          idNumber: 'S1234567D',
          nationality: 'Singapore',
          dateOfBirth: '1985-04-12',
          address: '10 First Road, Singapore 111111',
          occupation: 'Director',
          ownershipPercent: 60,
          pepDeclared: false,
        },
        {
          legalName: 'Tan Second',
          idType: 'NRIC',
          idNumber: 'T0712345G',
          nationality: 'Singapore',
          dateOfBirth: '2007-03-19',
          address: '20 Second Road, Singapore 222222',
          occupation: 'Senior Advisor',
          ownershipPercent: 40,
          pepDeclared: true,
        },
      ],
    })
    const view = await caseForAgent(teamCase.id, agent.id)
    // API JSON must remain strictly masked and strip server-only ciphertexts.
    const viewJson = JSON.stringify(view)
    expect(viewJson).not.toContain('202012345K')
    expect(viewJson).not.toContain('S1234567D')
    expect(viewJson).not.toContain('T0712345G')
    expect(viewJson).not.toContain('S8011223C')
    expect(viewJson).not.toContain('idNumberEncrypted')
    expect(view.beneficialOwners.map((bo) => [bo.ordinal, bo.legalName, bo.address, bo.occupation])).toEqual([
      [0, 'Lim First', '10 First Road, Singapore 111111', 'Director'],
      [1, 'Tan Second', '20 Second Road, Singapore 222222', 'Senior Advisor'],
    ])

    // Decide any match on Tan Second (matches fixture Tan Jun Jie? Check open matches and decide if any).
    for (const run of view.screeningRuns) {
      for (const cand of run.candidates) {
        if (cand.decision === null) {
          await decideCandidate(cand.id, agent.id, 'NOT_A_MATCH', 'Different person and ID')
        }
      }
    }

    // Declared PEP on BO makes answers.pep: false invalid.
    await expect(assessRisk(teamCase.id, owner.id, clear)).rejects.toThrow(
      'declared a politically exposed person status',
    )

    // Owner assesses risk (different RES from originating case.agentId), approves, and completes.
    await assessRisk(teamCase.id, owner.id, { ...clear, pep: true }, 'Company reserves')
    await approveHighRiskCase(teamCase.id, owner.id, { designation: 'KEO' })
    const { contentHash } = await completeCase(teamCase.id, owner.id)

    // Mutate live branding after completion; frozen snapshot and hash must remain intact.
    await db.agentBranding.update({ where: { stakeholderId: agent.id }, data: { ceaRegistration: 'R999999Z' } })
    const model = await cddRecordModel(teamCase.id, owner.id)
    expect(model.verified).toBe(true)
    expect(model.contentHash).toBe(contentHash)
    expect(model.ceaRegistration).toBe('R011111A')
    expect(model.risk.declaringRes.name).toBe(owner.name)
    expect(model.risk.declaringRes.ceaRegistration).toBe('R022222B')
    // Official CEA compliance PDF model prints full UEN, BO NRICs, and Senior Management NRIC.
    expect(model.client.id).toBe('UEN/Reg No. 202012345K')
    expect(model.beneficialOwners.map((bo) => bo.idLabel)).toEqual(['NRIC S1234567D', 'NRIC T0712345G'])
    expect(model.client.entityDetails?.seniorManagement?.[0]?.idNumberDisplay).toBe('S8011223C')
    expect(model.client.entityDetails?.seniorManagement?.[0]?.idNumberEncrypted).toBeUndefined()

    await db.agentBranding.deleteMany({ where: { stakeholderId: { in: [agent.id, owner.id] } } })
  })

  it('guards approval concurrency, clears Form D eaReview on reassessment, binds tenancy parties, blocks dual clients, auto-links renewals, freezes actorNames, avoids BO fallback duplication, and prevents reminder starvation', async () => {
    const owner = await person('Owner R4')
    const agent = await person('Agent R4')
    const landlord = await person('Landlord R4')
    const tenant = await person('Tenant R4')
    const agency = await db.agency.create({ data: { name: `R4 Realty ${tag}` } })
    agencies.push(agency.id)
    await db.agencyMembership.createMany({
      data: [
        { agencyId: agency.id, stakeholderId: owner.id, role: 'OWNER', status: 'ACTIVE' },
        { agencyId: agency.id, stakeholderId: agent.id, role: 'AGENT', status: 'ACTIVE' },
      ],
    })
    const prop = await db.property.create({
      data: { line1: '40 Convergence Way', postalCode: '444444', type: 'PRIVATE_NON_LANDED', agencyId: agency.id },
    })
    properties.push(prop.id)
    const tenancy1 = await db.tenancy.create({
      data: {
        propertyId: prop.id,
        landlordId: landlord.id,
        tenantId: tenant.id,
        agentId: agent.id,
        agencyId: agency.id,
        startDate: new Date('2025-01-01'),
        endDate: new Date('2025-12-31'),
        monthlyRent: 4000,
        deposit: 8000,
      },
    })
    const tenancy2 = await db.tenancy.create({
      data: {
        propertyId: prop.id,
        landlordId: landlord.id,
        tenantId: tenant.id,
        agentId: agent.id,
        agencyId: agency.id,
        renewedFromId: tenancy1.id,
        startDate: new Date('2026-01-01'),
        endDate: new Date('2026-12-31'),
        monthlyRent: 4200,
        deposit: 8400,
      },
    })
    tenancies.push(tenancy2.id, tenancy1.id)

    // P1-6: startDeal with tenancyId and no clientEmail binds directly to tenancy.landlordId.
    const llCase = await startDeal(agent.id, {
      clientName: landlord.name,
      clientRole: 'LANDLORD',
      tenancyId: tenancy1.id,
    })
    expect(llCase.clientId).toBe(landlord.id)

    // P1-7: Same agent cannot also create TENANT as CLIENT on the same tenancy via startDeal or verifyTenancyParties.
    await expect(
      startDeal(agent.id, {
        clientName: tenant.name,
        clientRole: 'TENANT',
        partyRelation: 'CLIENT',
        tenancyId: tenancy1.id,
      }),
    ).rejects.toThrow('cannot represent both the landlord and the tenant')
    await expect(
      verifyTenancyParties(agent.id, tenancy1.id, ['TENANT'], { partyRelation: 'CLIENT' }),
    ).rejects.toThrow('cannot represent both the landlord and the tenant')

    // Recording the other side as UNREPRESENTED_COUNTERPARTY succeeds.
    const ucpCase = await startDeal(agent.id, {
      clientName: tenant.name,
      clientRole: 'TENANT',
      partyRelation: 'UNREPRESENTED_COUNTERPARTY',
      tenancyId: tenancy1.id,
    })
    expect(ucpCase.clientId).toBe(tenant.id)
    expect(ucpCase.partyRelation).toBe('UNREPRESENTED_COUNTERPARTY')

    // Submit entity particulars with two same-named BOs (second intentionally omits address/occupation).
    await submitParticularsInPerson(llCase.id, agent.id, {
      kind: 'ENTITY',
      entityDetails: {
        entityName: 'Convergence Pte Ltd',
        registrationNumber: '202112345K',
        registeredAddress: '40 Convergence Way, #04-01, Singapore 444444',
        incorporationDate: '2021-01-15',
        countryOfIncorporation: 'Singapore',
        businessActivity: 'Property Holding',
        entityType: 'PRIVATE_COMPANY',
        representativeAuthorised: true,
        representativeName: 'Tan Twin',
        seniorManagementAreBeneficialOwners: false,
        seniorManagement: [
          {
            designation: 'Managing Director',
            fullName: 'Lim First',
            idType: 'NRIC',
            idNumber: 'S8011223C',
            nationality: 'Singapore',
          },
        ],
      },
      beneficialOwners: [
        {
          legalName: 'Tan Twin',
          idType: 'NRIC',
          idNumber: 'S1234567D',
          nationality: 'Singapore',
          dateOfBirth: '1985-04-12',
          address: '10 Twin Street, Singapore 123456',
          occupation: 'Director',
          ownershipPercent: 50,
          pepDeclared: false,
        },
        {
          legalName: 'Tan Twin',
          idType: 'NRIC',
          idNumber: 'T0712345G',
          nationality: 'Singapore',
          dateOfBirth: '2007-03-19',
          address: null,
          occupation: null,
          ownershipPercent: 50,
          pepDeclared: false,
        },
      ],
    })
    const boView = await caseForAgent(llCase.id, agent.id)
    expect(boView.submissionSeq).toBe(2)
    expect(boView.assessmentRevision).toBeNull()
    expect(boView.beneficialOwners[0].address).toBe('10 Twin Street, Singapore 123456')
    expect(boView.beneficialOwners[1].address).toBeNull()
    expect(boView.beneficialOwners[1].occupation).toBeNull()

    // Assess risk as HIGHER, record Form D EA review, then test P1-3 concurrency and P1-4 reassessment clearing eaReview.
    await assessRisk(llCase.id, agent.id, { ...clear, cash: true }, 'Personal Savings', {
      ongoingReview: { natureOfRelationship: 'Landlord lease', informationStillCurrent: true },
    })
    await recordOngoingEaReview(llCase.id, owner.id, {
      agreesWithRes: true,
      riskRatingAction: 'MAINTAINED',
    })
    const beforeReassess = await caseForAgent(llCase.id, agent.id)
    expect(beforeReassess.assessmentRevision).toBe(1)
    expect((beforeReassess.riskAssessment?.ongoingReview as { eaReview?: { assessmentRevision?: number } })?.eaReview?.assessmentRevision).toBe(1)

    // Reassess without passing ongoingReview: must bump revision to 2 AND clear eaReview to null.
    await assessRisk(llCase.id, agent.id, { ...clear, cash: true }, 'Bank savings')
    const afterReassess = await caseForAgent(llCase.id, agent.id)
    expect(afterReassess.assessmentRevision).toBe(2)
    expect((afterReassess.riskAssessment?.ongoingReview as { eaReview?: unknown })?.eaReview).toBeNull()

    // P1-3: Stale expectedAssessmentRevision or expectedSubmissionSeq is rejected; current values succeed.
    await expect(
      approveHighRiskCase(llCase.id, owner.id, { expectedAssessmentRevision: 1 }),
    ).rejects.toThrow('This risk assessment was updated while you were reviewing it')
    await expect(
      approveHighRiskCase(llCase.id, owner.id, { expectedSubmissionSeq: 1 }),
    ).rejects.toThrow('This risk assessment was updated while you were reviewing it')
    await approveHighRiskCase(llCase.id, owner.id, {
      expectedAssessmentRevision: 2,
      expectedSubmissionSeq: 2,
      designation: 'KEO',
    })
    const { contentHash } = await completeCase(llCase.id, owner.id)

    // P2: Renaming every actor after completion must NOT alter cddRecordModel names or break verification.
    const originalAgentName = agent.name
    const originalOwnerName = owner.name
    await db.stakeholder.update({ where: { id: agent.id }, data: { name: 'Renamed Agent After Complete' } })
    await db.stakeholder.update({ where: { id: owner.id }, data: { name: 'Renamed Owner After Complete' } })
    const pdfModel = await cddRecordModel(llCase.id, owner.id)
    expect(pdfModel.verified).toBe(true)
    expect(pdfModel.contentHash).toBe(contentHash)
    expect(pdfModel.agent).toBe(originalAgentName)
    expect(pdfModel.completedBy).toBe(originalOwnerName)
    expect(pdfModel.risk.approvedBy).toBe(originalOwnerName)
    expect(pdfModel.client.obtained).toContain(originalAgentName)
    expect(pdfModel.client.idSeen).toContain(originalAgentName)
    expect(pdfModel.beneficialOwners[1].address).toBeNull()
    expect(pdfModel.trail.every((entry) => !entry.by.includes('Renamed'))).toBe(true)

    // P1-6: Passing renewedFromCaseId on a non-tenancy deal with no email unconditionally rejects client mismatch.
    await expect(
      startDeal(agent.id, {
        clientName: 'Unknown Person',
        clientRole: 'LANDLORD',
        agencyId: agency.id,
        renewedFromCaseId: llCase.id,
      }),
    ).rejects.toThrow('different client')

    // P1-10: Automatic renewal lineage on tenancy2 (renewedFromId = tenancy1.id) auto-links llCase.id!
    const autoRenewed = await startDeal(agent.id, {
      clientName: landlord.name,
      clientRole: 'LANDLORD',
      tenancyId: tenancy2.id,
    })
    expect(autoRenewed.renewedFromCaseId).toBe(llCase.id)
    expect(autoRenewed.clientId).toBe(landlord.id)

    // P2: Reminder starvation test: 3 exhausted older cases must not starve a 4th due case when limit = 2.
    const remAgent = await person('Agent Reminder Starve')
    await db.subscription.create({ data: { stakeholderId: remAgent.id, plan: 'PRO', seats: 1, status: 'comped' } })
    const baseTime = new Date('2026-11-01T00:00:00Z')
    const exhaustedIds: string[] = []
    for (let i = 0; i < 3; i++) {
      const c = await person(`Exhausted Client ${i}`)
      const oldCase = await startDeal(remAgent.id, { clientName: c.name, clientEmail: c.email, clientRole: 'TENANT' })
      exhaustedIds.push(oldCase.id)
      await db.cddEvent.createMany({
        data: [
          { caseId: oldCase.id, actorId: remAgent.id, kind: 'REQUEST_SENT', createdAt: new Date('2020-01-01T00:00:00Z') },
          { caseId: oldCase.id, actorId: null, kind: 'REQUEST_SENT', detail: { reminder: true }, createdAt: new Date('2020-01-02T00:00:00Z') },
          { caseId: oldCase.id, actorId: null, kind: 'REQUEST_SENT', detail: { reminder: true }, createdAt: new Date('2020-01-04T00:00:00Z') },
        ],
      })
    }
    const freshClient = await person('Fresh Reminder Client')
    const freshCase = await startDeal(remAgent.id, {
      clientName: freshClient.name,
      clientEmail: freshClient.email,
      clientRole: 'TENANT',
    })
    await db.cddEvent.create({
      data: { caseId: freshCase.id, actorId: remAgent.id, kind: 'REQUEST_SENT', createdAt: baseTime },
    })
    const reminded = await sendDueReminders(new Date(baseTime.getTime() + 25 * 60 * 60 * 1000), 2)
    expect(reminded).toContain(freshCase.id)
    for (const oldId of exhaustedIds) {
      expect(reminded).not.toContain(oldId)
    }
  })
})

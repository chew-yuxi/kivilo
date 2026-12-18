import 'dart:async';

import 'package:flutter/material.dart';
import 'package:open_filex/open_filex.dart';
import 'package:share_plus/share_plus.dart';

import '../l10n/l10n.dart';
import '../models/agency.dart';
import '../models/cdd.dart';
import '../models/countries.dart';
import '../services/api.dart';
import '../services/apple_billing.dart';
import '../services/document_file.dart';
import '../services/play_billing.dart';
import '../services/report_pdf_file.dart';
import '../services/store_billing.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_layout.dart';
import '../ui/kivilo_skeleton.dart';
import '../ui/kivilo_theme.dart';
import 'billing_screen.dart';

/// CEA customer due diligence, the agent's side (plans/compliance-pack.md). The client
/// fills in their own particulars on the web; nothing here is ever shown to them, since
/// telling someone they are the subject of a report is an offence.

const _statusLabels = {
  'WAITING_FOR_CLIENT': 'Waiting for client',
  'NEEDS_REVIEW': 'Needs your review',
  'COMPLETE': 'Complete',
  'ESCALATED': 'Escalated',
};

String _role(String role) => role == 'LANDLORD' ? 'Landlord' : 'Tenant';

String _cddIdTypeLabel(String idType) => switch (idType) {
  'PASSPORT' => 'Passport',
  'COMPANY_REGISTRATION' => 'UEN / Reg. No.',
  _ => idType,
};

String _clientInitial(String name) {
  final trimmed = name.trim();
  return trimmed.isEmpty ? '?' : trimmed.characters.first.toUpperCase();
}

class _InlineMessage extends StatelessWidget {
  const _InlineMessage({
    required this.icon,
    required this.title,
    required this.body,
    this.actionLabel,
    this.onAction,
  });

  final IconData icon;
  final String title;
  final String body;
  final String? actionLabel;
  final VoidCallback? onAction;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.fromLTRB(16, 40, 16, 24),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Icon(icon, size: 36, color: context.kivilo.inkSubtle),
        const SizedBox(height: 14),
        Text(
          title,
          textAlign: TextAlign.center,
          style: Theme.of(context).textTheme.titleMedium,
        ),
        const SizedBox(height: 6),
        Text(body, textAlign: TextAlign.center),
        if (actionLabel != null) ...[
          const SizedBox(height: 16),
          OutlinedButton(onPressed: onAction, child: Text(actionLabel!)),
        ],
      ],
    ),
  );
}

class CddListScreen extends StatefulWidget {
  const CddListScreen({
    super.key,
    this.api,
    this.billing,
    this.agencyId,
    this.personal = false,
  });

  final Api? api;
  final StoreBilling? billing;
  final String? agencyId;
  final bool personal;

  @override
  State<CddListScreen> createState() => _CddListScreenState();
}

class _CddListScreenState extends State<CddListScreen> {
  late final _api = widget.api ?? Api();
  late Loading<CddCaseList> _loading = _api.load(_api.cddCases, retainKey: 'cdd-cases');
  StoreBilling? get _billing => widget.billing ?? AppleBilling.current ?? PlayBilling.current;

  Future<void> _refresh() async {
    final next = _api.load(_api.cddCases, savedFirst: false, retainKey: 'cdd-cases');
    setState(() => _loading = next);
    await next.fresh;
  }

  Future<void> _open(String id) async {
    await Navigator.of(context).push(
      MaterialPageRoute<void>(builder: (_) => CddCaseScreen(id: id, api: _api)),
    );
    if (mounted) await _refresh();
  }

  Future<({String? agencyId, List<AgencySummary> agencies})> _resolveWorkspace() async {
    if (widget.personal) {
      return (agencyId: null, agencies: const <AgencySummary>[]);
    }
    var resolvedAgencyId = widget.agencyId;
    var activeAgencies = const <AgencySummary>[];
    String? pref;
    try {
      pref = await _api.workspacePreference();
      if (resolvedAgencyId == null &&
          pref != null &&
          pref.isNotEmpty &&
          !const {'all', 'personal', 'landlord', 'tenant'}.contains(pref)) {
        resolvedAgencyId = pref;
      }
    } catch (_) {
      // Fall back to explicit widget.agencyId when preference is unavailable.
    }
    try {
      final index = await _api.agencies();
      activeAgencies = index.agencies;
      if (widget.agencyId == null && pref == 'personal') {
        resolvedAgencyId = null;
      } else if (resolvedAgencyId != null &&
          activeAgencies.isNotEmpty &&
          !activeAgencies.any((a) => a.id == resolvedAgencyId)) {
        resolvedAgencyId = activeAgencies.first.id;
      } else if (resolvedAgencyId == null &&
          pref != 'personal' &&
          activeAgencies.isNotEmpty) {
        resolvedAgencyId = activeAgencies.first.id;
      }
    } catch (_) {
      // Keep resolvedAgencyId from widget.agencyId or workspacePreference.
    }
    return (agencyId: resolvedAgencyId, agencies: activeAgencies);
  }

  Future<void> _openBilling() async {
    final billing = _billing;
    if (billing == null) return;
    final workspace = await _resolveWorkspace();
    if (!mounted) return;
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => BillingScreen(
          api: _api,
          billing: billing,
          initialWorkspace: workspace.agencyId ?? 'personal',
        ),
      ),
    );
    if (mounted) await _refresh();
  }

  Future<void> _start() async {
    final workspace = await _resolveWorkspace();
    if (!mounted) return;
    final id = await showKiviloDrawer<String>(
      context: context,
      builder: (_) => _StartDealDrawer(
        api: _api,
        initialAgencyId: workspace.agencyId,
        agencies: workspace.agencies,
      ),
    );
    if (id != null && mounted) await _open(id);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Client checks')),
    body: KiviloContent(
      maxWidth: 840,
      child: RefreshIndicator(
        onRefresh: _refresh,
        child: StreamBuilder<CddCaseList>(
          initialData: _loading.latest,
          stream: _loading.stream,
          builder: (context, snapshot) {
            final text = Theme.of(context).textTheme;
            final cases = snapshot.data?.cases;
            final freeLeft = snapshot.data?.freeChecksLeft;
            final refusal =
                snapshot.hasError &&
                snapshot.error is ApiFailure &&
                const {401, 403, 404}.contains(
                  (snapshot.error as ApiFailure).statusCode,
                );
            return ListView(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: kiviloScreenPadding,
              children: [
                Text(
                  'Check who your clients are before a deal, as CEA requires. The client '
                  'sends their own details, Kivilo screens them, and you keep the record.',
                  style: text.bodyMedium,
                ),
                AnimatedSize(
                  duration: MediaQuery.disableAnimationsOf(context)
                      ? Duration.zero
                      : const Duration(milliseconds: 200),
                  curve: Curves.easeOutCubic,
                  alignment: Alignment.topCenter,
                  child: freeLeft != null
                      ? Padding(
                          padding: const EdgeInsets.only(top: 12),
                          child: KiviloNotice(
                            tone: freeLeft > 0
                                ? KiviloTone.info
                                : KiviloTone.warning,
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: [
                                Text(
                                  freeLeft > 0
                                      ? 'Free plan: $freeLeft of 3 client checks left.'
                                      : 'The Free plan includes 3 client checks per agent, and all 3 are used.',
                                ),
                                if (freeLeft == 0) ...[
                                  const SizedBox(height: 8),
                                  Text(
                                    t.cddUpgradeToProBody,
                                    style: text.bodySmall,
                                  ),
                                  if (_billing != null) ...[
                                    const SizedBox(height: 12),
                                    OutlinedButton(
                                      onPressed: _openBilling,
                                      child: Text(t.upgradeToPro),
                                    ),
                                  ],
                                ],
                              ],
                            ),
                          ),
                        )
                      : const SizedBox.shrink(),
                ),
                const SizedBox(height: 16),
                FilledButton.icon(
                  onPressed: freeLeft == 0 ? null : _start,
                  icon: const Icon(Icons.add, size: 20),
                  label: const Text('Start a deal'),
                ),
                const SizedBox(height: kiviloSectionGap),
                if ((cases == null || refusal) && snapshot.hasError)
                  _InlineMessage(
                    icon: Icons.error_outline,
                    title: 'Could not load your cases',
                    body: plainError(snapshot.error!),
                    actionLabel: 'Try again',
                    onAction: _refresh,
                  )
                else if (cases == null)
                  const KiviloListSkeleton(rows: 3)
                else if (cases.isEmpty)
                  const _InlineMessage(
                    icon: Icons.fact_check_outlined,
                    title: 'No clients checked yet',
                    body: 'Start a deal when you take on a landlord or tenant. Kivilo asks them for '
                        'their details, checks the sanctions lists and keeps the record for you.',
                  )
                else
                  for (final item in cases) ...[
                    _CaseRow(item: item, onTap: () => _open(item.id)),
                    const SizedBox(height: 8),
                  ],
              ],
            );
          },
        ),
      ),
    ),
  );
}

class _CaseRow extends StatelessWidget {
  const _CaseRow({required this.item, required this.onTap});

  final CddCaseSummary item;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final complete = item.status == 'COMPLETE';
    final (fill, ink) = switch (item.status) {
      _ when item.needsCorrection => (kivilo.amberSoft, kivilo.amber),
      'ESCALATED' => (kivilo.redSoft, kivilo.red),
      'COMPLETE' => (kivilo.greenSoft, kivilo.green),
      'NEEDS_REVIEW' => (kivilo.roseBlush, kivilo.accent),
      _ => (kivilo.surfaceRaised, kivilo.inkSecondary),
    };
    final detail = [_role(item.clientRole), ?item.property].join(', ');
    return Card(
      margin: EdgeInsets.zero,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(16),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  Container(
                    width: 40,
                    height: 40,
                    alignment: Alignment.center,
                    decoration: BoxDecoration(color: fill, borderRadius: BorderRadius.circular(12)),
                    child: complete
                        ? Icon(Icons.check_rounded, color: ink, size: 22)
                        : Text(_clientInitial(item.clientName), style: text.titleMedium?.copyWith(color: ink)),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(item.clientName, style: text.titleMedium),
                        const SizedBox(height: 2),
                        Text(detail, style: text.bodySmall, maxLines: 1, overflow: TextOverflow.ellipsis),
                      ],
                    ),
                  ),
                  Icon(Icons.chevron_right, color: kivilo.inkSubtle),
                ],
              ),
              const SizedBox(height: 14),
              Row(
                children: [
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                    decoration: BoxDecoration(color: fill, borderRadius: BorderRadius.circular(999)),
                    child: Text(
                      item.needsCorrection
                          ? 'Needs correcting'
                          : item.openMatches > 0 && item.status != 'ESCALATED'
                          ? '${item.openMatches} to decide'
                          : _statusLabels[item.status] ?? item.status,
                      style: text.labelMedium?.copyWith(color: ink),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: ClipRRect(
                      borderRadius: BorderRadius.circular(4),
                      child: LinearProgressIndicator(
                        value: item.stepsDone / 5,
                        minHeight: 4,
                        backgroundColor: kivilo.hairline,
                        color: complete ? kivilo.green : kivilo.accent,
                      ),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Text('${item.stepsDone}/5', style: text.labelMedium?.copyWith(color: kivilo.inkSecondary)),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _StartDealDrawer extends StatefulWidget {
  const _StartDealDrawer({
    required this.api,
    this.initialAgencyId,
    this.agencies = const [],
  });

  final Api api;
  final String? initialAgencyId;
  final List<AgencySummary> agencies;

  @override
  State<_StartDealDrawer> createState() => _StartDealDrawerState();
}

class _StartDealDrawerState extends State<_StartDealDrawer> {
  final _name = TextEditingController();
  final _email = TextEditingController();
  String _role = 'LANDLORD';
  String _partyRelation = 'CLIENT';
  late String? _agencyId = widget.initialAgencyId;
  bool _saving = false;
  String? _error;

  @override
  void dispose() {
    _name.dispose();
    _email.dispose();
    super.dispose();
  }

  Future<void> _start() async {
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      final email = _email.text.trim();
      final id = await widget.api.startDeal(
        clientName: _name.text.trim(),
        clientEmail: email.isEmpty ? null : email,
        clientRole: _role,
        partyRelation: _partyRelation,
        agencyId: _agencyId,
        personal: _agencyId == null,
      );
      if (mounted) Navigator.of(context).pop(id);
    } catch (error) {
      if (mounted) setState(() => _error = plainError(error));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) => KiviloDrawer(
    title: const Text('Start a deal'),
    content: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (widget.agencies.isNotEmpty) ...[
          KiviloSelectField<String>(
            label: 'Team',
            value: _agencyId ?? '',
            options: [
              const KiviloSelectOption(value: '', label: 'Personal'),
              for (final agency in widget.agencies)
                KiviloSelectOption(value: agency.id, label: agency.name),
            ],
            onChanged: (value) =>
                setState(() => _agencyId = value.isEmpty ? null : value),
          ),
          const SizedBox(height: 12),
        ],
        const Text('Who is your client in this deal?'),
        const SizedBox(height: 12),
        KiviloSegmentedControl<String>(
          value: _role,
          options: const [
            KiviloSegmentOption(value: 'LANDLORD', label: 'Landlord'),
            KiviloSegmentOption(value: 'TENANT', label: 'Tenant'),
          ],
          onChanged: (value) => setState(() => _role = value!),
        ),
        const SizedBox(height: 12),
        KiviloSegmentedControl<String>(
          value: _partyRelation,
          options: const [
            KiviloSegmentOption(value: 'CLIENT', label: 'Client'),
            KiviloSegmentOption(
              value: 'UNREPRESENTED_COUNTERPARTY',
              label: 'Unrepresented',
            ),
          ],
          onChanged: (value) => setState(() => _partyRelation = value!),
        ),
        const SizedBox(height: 16),
        TextField(
          controller: _name,
          textCapitalization: TextCapitalization.words,
          decoration: const InputDecoration(labelText: 'Client’s name'),
        ),
        const SizedBox(height: 12),
        TextField(
          controller: _email,
          keyboardType: TextInputType.emailAddress,
          autocorrect: false,
          decoration: const InputDecoration(
            labelText: 'Client’s email',
            helperText: 'To send them the form. Leave empty to fill it in together.',
            helperMaxLines: 2,
          ),
        ),
        if (_error != null) ...[
          const SizedBox(height: 12),
          KiviloNotice(tone: KiviloTone.error, child: Text(_error!)),
        ],
      ],
    ),
    actions: [
      FilledButton(
        onPressed: _saving ? null : _start,
        child: Text(_saving ? 'Starting…' : 'Start'),
      ),
    ],
  );
}

class CddCaseScreen extends StatefulWidget {
  const CddCaseScreen({super.key, required this.id, this.api});

  final String id;
  final Api? api;

  @override
  State<CddCaseScreen> createState() => _CddCaseScreenState();
}

class _CddCaseScreenState extends State<CddCaseScreen> {
  late final _api = widget.api ?? Api();
  late Loading<CddCase> _loading = _api.load(() => _api.cddCase(widget.id), retainKey: 'cdd:${widget.id}');
  bool _busy = false;

  Future<void> _refresh() async {
    final next = _api.load(() => _api.cddCase(widget.id), savedFirst: false, retainKey: 'cdd:${widget.id}');
    setState(() => _loading = next);
    await next.fresh;
  }

  Future<void> _run(Future<void> Function() action) async {
    setState(() => _busy = true);
    try {
      await action();
      await _refresh();
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(plainError(error))));
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _request(CddCase item, {required bool share}) => _run(() async {
    final request = await _api.requestParticulars(item.id);
    if (!mounted) return;
    if (share) {
      await SharePlus.instance.share(
        ShareParams(
          text: 'Hi ${item.clientName}, please fill in your details for our rental here. '
              'Agents must confirm who their clients are before a deal, under CEA rules: ${request.url}',
        ),
      );
    } else {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            request.emailed
                ? 'Sent to ${item.clientEmail}.'
                : 'Already sent in the last ten minutes. You can share the link instead.',
          ),
        ),
      );
    }
  });

  Future<void> _inPerson(CddCase item) async {
    final saved = await Navigator.of(context).push<bool>(
      MaterialPageRoute(builder: (_) => CddParticularsScreen(caseId: item.id, clientName: item.clientName, api: _api)),
    );
    if (saved == true && mounted) await _refresh();
  }

  Future<void> _decide(CddCase item, CddScreeningRun run, CddMatch match) async {
    final subject = item.subjectForRun(run);
    final decision = await showKiviloDrawer<({bool confirmed, String reason})>(
      context: context,
      builder: (_) => _DecisionDrawer(match: match, subject: subject),
    );
    if (decision == null) return;
    await _run(() => _api.decideMatch(match.id, confirmed: decision.confirmed, reason: decision.reason));
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Client check')),
    body: KiviloContent(
      maxWidth: 840,
      child: RefreshIndicator(
        onRefresh: _refresh,
        child: StreamBuilder<CddCase>(
          initialData: _loading.latest,
          stream: _loading.stream,
          builder: (context, snapshot) {
            final item = snapshot.data;
            final refusal =
                snapshot.hasError &&
                snapshot.error is ApiFailure &&
                const {401, 403, 404}.contains(
                  (snapshot.error as ApiFailure).statusCode,
                );
            if ((item == null || refusal) && snapshot.hasError) {
              return KiviloMessage(
                icon: Icons.error_outline,
                title: 'Could not load this case',
                body: plainError(snapshot.error!),
                actionLabel: 'Try again',
                onAction: _refresh,
              );
            }
            if (item == null) {
              return const Center(child: CircularProgressIndicator());
            }
            return ListView(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: kiviloScreenPadding,
              children: _sections(context, item),
            );
          },
        ),
      ),
    ),
  );

  /// Sets the particulars aside, then emails the client the form again when there is an
  /// address; without one, the waiting step offers the link and filling in together.
  Future<void> _askCorrection(CddCase item, String? problem, {String? reason}) async {
    final sure = await showKiviloDrawer<bool>(
      context: context,
      builder: (context) => KiviloDrawer(
        title: const Text('Ask for corrected details?'),
        content: Text(
          [
            '${item.clientName} will be asked to send their details again'
                '${item.clientEmail == null ? '' : ', by email'}.',
            'The details they sent are kept in the record, set aside.',
          ].join(' '),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(context).pop(), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.of(context).pop(true), child: const Text('Ask again')),
        ],
      ),
    );
    if (sure != true) return;
    await _run(() async {
      await _api.requestCorrection(item.id, reason: problem == null ? reason : null);
      if (item.clientEmail != null) await _api.requestParticulars(item.id);
    });
  }

  Future<void> _checkId(CddCase item) async {
    final p = item.particulars!;
    final isEntityWithBos = p.isEntity && item.beneficialOwners.isNotEmpty;
    final document = switch (p.idType) {
      'PASSPORT' => 'passport',
      'COMPANY_REGISTRATION' => 'company registration (UEN)',
      _ => p.idType,
    };
    final answer = await showKiviloDrawer<bool>(
      context: context,
      builder: (context) => KiviloDrawer(
        title: Text(
          isEntityWithBos
              ? 'Seen ${item.clientName}’s registration and IDs?'
              : 'Seen ${item.clientName}’s $document?',
        ),
        content: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              isEntityWithBos
                  ? 'Confirm you have seen the entity registration and the original ID of each '
                      'beneficial owner, in person or on a video call, and that they match what '
                      'was sent. This is recorded under your name.'
                  : 'Confirm you have seen the original document, in person or on a video call, and that '
                      'it matches what the client sent. This is recorded under your name.',
              style: Theme.of(context).textTheme.bodyMedium,
            ),
            const SizedBox(height: 16),
            _Facts(rows: [
              (p.isEntity ? 'Entity name' : 'Name', p.legalName),
              (_cddIdTypeLabel(p.idType), 'ends ${p.idNumber.replaceAll('*', '')}'),
              if (p.dateOfBirth case final born?) ('Date of birth', _tryFormatDate(born)),
              (p.isEntity ? 'Country' : 'Nationality', p.nationality),
            ]),
            if (isEntityWithBos) ...[
              for (final (index, bo) in item.beneficialOwners.indexed) ...[
                const SizedBox(height: 12),
                Text(
                  'Beneficial owner ${index + 1}',
                  style: Theme.of(context).textTheme.labelLarge,
                ),
                const SizedBox(height: 6),
                _Facts(rows: [
                  ('Name', bo.legalName),
                  (_cddIdTypeLabel(bo.idType), 'ends ${bo.idNumber.replaceAll('*', '')}'),
                  if (bo.dateOfBirth case final born?) ('Date of birth', _tryFormatDate(born)),
                  ('Nationality', bo.nationality),
                ]),
              ],
            ],
            const SizedBox(height: 8),
            TextButton(
              style: kiviloTertiaryStyle(context),
              onPressed: () => Navigator.of(context).pop(false),
              child: const Text('It doesn’t match the ID'),
            ),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(context).pop(), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.of(context).pop(true), child: const Text('It matches')),
        ],
      ),
    );
    if (answer == true) await _run(() => _api.confirmIdSighted(item.id));
    if (answer != false || !mounted) return;
    final reason = await showKiviloDrawer<String>(context: context, builder: (_) => const _MismatchDrawer());
    if (reason != null && mounted) await _askCorrection(item, null, reason: reason);
  }

  Future<void> _assess(CddCase item) async {
    final saved = await Navigator.of(context).push<bool>(
      MaterialPageRoute(builder: (_) => CddRiskScreen(item: item, api: _api)),
    );
    if (saved == true && mounted) await _refresh();
  }

  Future<void> _approveHigherRisk(CddCase item) async {
    final approval =
        await showKiviloDrawer<
          ({
            bool approved,
            bool alignsWithResRecommendation,
            String? designation,
            String? reason,
          })
        >(
          context: context,
          builder: (_) => _ApproveHighRiskDrawer(
            isSoleProprietor: item.isSoleProprietor,
            resRecommendation: item.resRecommendation,
            resRecommendationReason:
                item.riskEnhancedDetails?['resRecommendationReason'] as String?,
          ),
        );
    if (approval == null || !mounted) return;
    await _run(
      () => _api.approveCddCase(
        item.id,
        approved: approval.approved,
        designation: approval.designation,
        alignsWithResRecommendation: approval.alignsWithResRecommendation,
        reason: approval.reason,
        expectedAssessmentRevision: item.assessmentRevision,
        expectedSubmissionSeq: item.submissionSeq,
      ),
    );
  }

  Future<void> _complete(CddCase item) async {
    final sure = await showKiviloDrawer<bool>(
      context: context,
      builder: (context) => KiviloDrawer(
        title: const Text('Complete due diligence?'),
        content: Text(
          'The record of ${item.clientName} is locked and fingerprinted. Nothing in it can change '
          'after this.',
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(context).pop(), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.of(context).pop(true), child: const Text('Complete')),
        ],
      ),
    );
    if (sure != true || !mounted) return;
    setState(() => _busy = true);
    try {
      await _api.completeCase(item.id);
      final done = await _api.cddCase(item.id);
      if (!mounted) return;
      await Navigator.of(context).push<void>(MaterialPageRoute(builder: (_) => CddCompletedScreen(item: done, api: _api)));
      if (mounted) await _refresh();
    } catch (error) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(plainError(error))));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  List<Widget> _sections(BuildContext context, CddCase item) {
    final text = Theme.of(context).textTheme;
    final p = item.particulars;
    final latestRuns = item.latestRunsBySubject;
    final hasAnyRun = latestRuns.isNotEmpty;
    final hasScreening = item.allSubjectsScreened;
    final escalated = item.status == 'ESCALATED';
    final complete = item.status == 'COMPLETE';

    // Particulars that fail a rule tightened since they were sent count as not received:
    // nothing after them can be relied on until the client corrects them.
    final problem = item.particularsProblem;
    final received = p != null && problem == null;
    final idSeen = received && p.idSighted;
    final screened = received && hasScreening && item.openMatches.isEmpty && !escalated;
    final assessed = item.riskLevel != null;
    final approvalRequired = item.riskLevel == 'HIGHER' && item.approvedAt == null;
    final explicitlyDeclined =
        approvalRequired && item.riskApproval?['approved'] == false;
    final done = [received, idSeen, screened, assessed && !approvalRequired, complete]
        .where((step) => step)
        .length;

    final ruledOut = item.ruledOut.length;
    final latestLists = item.latestLists;
    final seniorManagement = _seniorManagementRows(p);
    return [
      _Summary(item: item, done: done),
      AnimatedSize(
        duration: MediaQuery.disableAnimationsOf(context)
            ? Duration.zero
            : const Duration(milliseconds: 200),
        curve: Curves.easeOutCubic,
        alignment: Alignment.topCenter,
        child: escalated
            ? const Padding(
                padding: EdgeInsets.only(top: 16),
                child: KiviloNotice(
                  tone: KiviloTone.error,
                  child: Text(
                    'You confirmed a match. Stop dealing with this client, do not tell them, and file a '
                    'suspicious transaction report with the Suspicious Transaction Reporting Office. Tell '
                    'your agency’s key executive officer.',
                  ),
                ),
              )
            : const SizedBox.shrink(),
      ),
      const SizedBox(height: 16),
      Card(
        margin: EdgeInsets.zero,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 18, 16, 6),
          child: Column(
            children: [
              _Step(
                icon: Icons.description_outlined,
                title: 'Particulars received',
                state: problem != null
                    ? _StepState.failed
                    : received
                    ? _StepState.done
                    : _StepState.current,
                status: problem != null
                    ? 'Needs correcting: ${problem.message}'
                    : received
                    ? [
                        p.submittedInPerson ? 'Taken in person' : 'Sent by the client',
                        if (p.submittedAt case final at?) _dateTime(at),
                      ].join(', ')
                    : [
                        'Waiting for ${item.clientName}',
                        if (item.requestedAt case final at?) 'form emailed ${_dateTime(at)}',
                      ].join(', '),
                children: problem != null
                    ? [
                        FilledButton(
                          onPressed: _busy ? null : () => _askCorrection(item, problem.message),
                          child: const Text('Ask for corrected details'),
                        ),
                      ]
                    : received
                    ? const []
                    : [
                        if (item.clientEmail != null) ...[
                          FilledButton.icon(
                            onPressed: _busy ? null : () => _request(item, share: false),
                            icon: const Icon(Icons.mail_outline, size: 20),
                            label: Text(item.requestedAt == null ? 'Email the form' : 'Email it again'),
                          ),
                          const SizedBox(height: kiviloButtonGap),
                        ],
                        OutlinedButton.icon(
                          onPressed: _busy ? null : () => _request(item, share: true),
                          icon: const Icon(Icons.share_outlined, size: 18),
                          label: const Text('Share the link'),
                        ),
                        const SizedBox(height: kiviloButtonGap),
                        OutlinedButton.icon(
                          onPressed: _busy ? null : () => _inPerson(item),
                          icon: const Icon(Icons.person_outline, size: 18),
                          label: const Text('Fill in together'),
                        ),
                      ],
              ),
              _Step(
                icon: Icons.person_outline,
                title: 'ID checked',
                state: idSeen
                    ? _StepState.done
                    : received && !escalated
                    ? _StepState.current
                    : _StepState.pending,
                status: idSeen
                    ? ['Original ID seen', if (p.idSightedAt case final at?) _dateTime(at)].join(', ')
                    : escalated
                    ? 'Stopped by the confirmed match'
                    : received
                    ? 'Compare the particulars below with the original ID, in person or on a video call'
                    : problem != null
                    ? 'After the particulars are corrected'
                    : 'After the particulars arrive',
                children: [
                  if (received && !idSeen && !escalated)
                    FilledButton(
                      onPressed: _busy ? null : () => _checkId(item),
                      child: const Text('I’ve seen the original ID'),
                    ),
                ],
              ),
              _Step(
                icon: Icons.fact_check_outlined,
                title: 'Sanctions and PEP screening',
                state: escalated
                    ? _StepState.failed
                    : screened
                    ? _StepState.done
                    : received
                    ? _StepState.current
                    : _StepState.pending,
                status: escalated
                    ? 'Confirmed match'
                    : screened
                    ? '${_screeningOutcomeLabel(item, ruledOut)}, ${latestLists.join(', ')}'
                    : problem != null
                    ? 'Runs again on the corrected particulars'
                    : !received
                    ? 'Runs when the particulars arrive'
                    : !hasScreening
                    ? (hasAnyRun
                          ? 'Screening incomplete. Screen the remaining subjects now'
                          : 'Not screened yet. The lists could not be checked when the particulars arrived')
                    : '${item.openMatches.length} possible ${item.openMatches.length == 1 ? 'match' : 'matches'} to decide',
                children: [
                  if (received && !hasScreening)
                    FilledButton.icon(
                      onPressed: _busy ? null : () => _run(() => _api.rescreen(item.id)),
                      icon: const Icon(Icons.refresh, size: 20),
                      label: const Text('Screen now'),
                    ),
                  if (hasAnyRun && (item.openMatches.isNotEmpty || escalated))
                    for (final run in latestRuns)
                      for (final match in run.matches) ...[
                        _MatchCard(
                          match: match,
                          subjectLabel: _matchSubjectLabel(item, run),
                          onDecide: _busy || match.decision != null
                              ? null
                              : () => _decide(item, run, match),
                        ),
                        const SizedBox(height: 8),
                      ],
                ],
              ),
              _Step(
                icon: Icons.verified_outlined,
                title: 'Risk assessment',
                state: assessed && !approvalRequired
                    ? _StepState.done
                    : (idSeen && screened) || approvalRequired
                    ? _StepState.current
                    : _StepState.pending,
                status: assessed
                    ? item.riskLevel == 'HIGHER'
                          ? (item.approvedAt != null
                                ? 'Higher risk, approved${item.approvedBy != null ? ' by ${item.approvedBy}' : ''}'
                                : explicitlyDeclined
                                ? 'Higher risk: not approved to proceed'
                                : 'Higher risk: prior approval required before completing')
                          : 'Standard risk'
                    : escalated
                    ? 'Stopped by the confirmed match'
                    : idSeen && screened
                    ? '${item.riskQuestions.length} questions about this client and deal'
                    : 'After the ID check and screening',
                children: [
                  if (idSeen && screened && !assessed)
                    FilledButton(
                      onPressed: _busy ? null : () => _assess(item),
                      child: const Text('Assess risk'),
                    ),
                  if (approvalRequired && !complete) ...[
                    if (item.canApproveHighRisk)
                      FilledButton(
                        onPressed: _busy ? null : () => _approveHigherRisk(item),
                        child: const Text('Approve higher-risk case'),
                      )
                    else
                      const KiviloNotice(
                        tone: KiviloTone.warning,
                        child: Text(
                          'Ask your agency owner or manager to approve this higher-risk case before completing.',
                        ),
                      ),
                    const SizedBox(height: 6),
                  ],
                  if (assessed && !complete)
                    TextButton(
                      style: kiviloTertiaryStyle(context),
                      onPressed: _busy ? null : () => _assess(item),
                      child: const Text('Change answers'),
                    ),
                ],
              ),
              _Step(
                icon: Icons.lock_outline,
                title: 'Complete',
                last: true,
                state: complete
                    ? _StepState.done
                    : idSeen && screened && assessed && !approvalRequired
                    ? _StepState.current
                    : _StepState.pending,
                status: complete
                    ? [
                        'Locked',
                        if (item.completedAt case final at?) _dateTime(at),
                      ].join(', ')
                    : escalated
                    ? 'Stopped by the confirmed match'
                    : approvalRequired
                    ? 'After higher-risk approval is recorded'
                    : idSeen && screened && assessed
                    ? 'Lock the record. Nothing in it can change after this'
                    : 'When every step above is done',
                children: [
                  if (!complete && idSeen && screened && assessed && !approvalRequired)
                    FilledButton(
                      onPressed: _busy ? null : () => _complete(item),
                      child: const Text('Complete due diligence'),
                    ),
                  if (complete)
                    OutlinedButton(
                      onPressed: () => Navigator.of(context).push<void>(
                        MaterialPageRoute(builder: (_) => CddCompletedScreen(item: item, api: _api)),
                      ),
                      child: const Text('View record'),
                    ),
                ],
              ),
            ],
          ),
        ),
      ),
      if (p != null) ...[
        const SizedBox(height: kiviloSectionGap),
        KiviloSectionHeading(
          title: 'Particulars',
          subtitle: idSeen
              ? null
              : (p.isEntity
                    ? 'Check these against ACRA records and original IDs'
                    : 'Check these against the original ID'),
        ),
        const SizedBox(height: kiviloHeadingGap),
        _Facts(rows: _particularsRows(p)),
        if (p.isEntity && item.beneficialOwners.isNotEmpty) ...[
          const SizedBox(height: kiviloSectionGap),
          KiviloSectionHeading(
            title: 'Beneficial owners',
            subtitle:
                '${item.beneficialOwners.length} ${item.beneficialOwners.length == 1 ? 'person' : 'people'}',
          ),
          const SizedBox(height: kiviloHeadingGap),
          for (final (index, bo) in item.beneficialOwners.indexed) ...[
            if (index > 0) const SizedBox(height: 10),
            _Facts(
              rows: _beneficialOwnerRows(bo, entityDetails: p.entityDetails),
            ),
          ],
        ],
        if (p.isEntity && seniorManagement.isNotEmpty) ...[
          const SizedBox(height: kiviloSectionGap),
          const KiviloSectionHeading(title: 'Senior management'),
          const SizedBox(height: kiviloHeadingGap),
          _Facts(rows: seniorManagement),
        ],
      ],
      const SizedBox(height: 24),
      Text(
        'Reference ${item.reference}',
        textAlign: TextAlign.center,
        style: text.bodySmall?.copyWith(color: context.kivilo.inkSubtle),
      ),
    ];
  }
}

String? _matchSubjectLabel(CddCase item, CddScreeningRun run) {
  if (item.beneficialOwners.isEmpty && run.subjectName == null) return null;
  final subject = item.subjectForRun(run);
  if (subject.isBeneficialOwner) return 'Beneficial owner: ${subject.name}';
  if (item.particulars?.isEntity == true) return 'Entity: ${subject.name}';
  return 'Client: ${subject.name}';
}

String _tryFormatDate(String raw) {
  final parsed = DateTime.tryParse(raw);
  return parsed == null ? raw : _date(parsed);
}

String _formatPercent(double value) {
  if (value == value.roundToDouble()) return '${value.round()}%';
  return '${value.toStringAsFixed(1)}%';
}

String _entityTypeLabel(String? type, String? other) => switch (type) {
  'LIMITED_PARTNERSHIP' => 'Limited partnership',
  'LIMITED_LIABILITY_PARTNERSHIP' => 'Limited liability partnership',
  'COMPANY' => 'Company',
  'CORPORATION' => 'Corporation',
  'TRUST' => 'Trust',
  'OTHERS' => (other?.trim().isNotEmpty == true) ? other!.trim() : 'Other',
  _ => type?.trim() ?? '',
};

String _screeningOutcomeLabel(
  CddCase item,
  int ruledOut, {
  bool compact = false,
}) {
  final parts = <String>[
    if (item.hasConfirmedPep) 'Confirmed PEP',
    if (ruledOut > 0)
      compact
          ? '$ruledOut ruled out'
          : '$ruledOut possible ${ruledOut == 1 ? 'match' : 'matches'} ruled out',
  ];
  return parts.isEmpty ? 'No match' : parts.join(', ');
}

List<(String, String)> _beneficialOwnerRows(
  CddBeneficialOwner bo, {
  Map<String, dynamic>? entityDetails,
}) {
  String? extraAddress;
  String? extraOccupation;
  final rawExtras = entityDetails?['beneficialOwnerExtras'];
  if (rawExtras is List) {
    final targetName = bo.legalName.trim().toLowerCase();
    for (final entry in rawExtras) {
      if (entry is! Map) continue;
      final map = entry.cast<String, dynamic>();
      if ((map['legalName'] as String?)?.trim().toLowerCase() == targetName) {
        extraAddress = (map['address'] as String?)?.trim();
        extraOccupation = (map['occupation'] as String?)?.trim();
        break;
      }
    }
  }
  final address = bo.address?.trim().isNotEmpty == true
      ? bo.address!.trim()
      : extraAddress;
  final occupation = bo.occupation?.trim().isNotEmpty == true
      ? bo.occupation!.trim()
      : extraOccupation;
  return [
    ('Name', bo.legalName),
    (_cddIdTypeLabel(bo.idType), bo.idNumber),
    if (bo.dateOfBirth case final born?) ('Date of birth', _tryFormatDate(born)),
    ('Nationality', bo.nationality),
    if (address != null && address.isNotEmpty) ('Address', address),
    if (occupation != null && occupation.isNotEmpty) ('Occupation', occupation),
    if (bo.ownershipPercent case final pct?) ('Ownership', _formatPercent(pct)),
    ('Public position', bo.pepDeclared ? 'PEP declared' : 'None declared'),
  ];
}

List<(String, String)> _seniorManagementRows(CddParticulars? p) {
  if (p == null || !p.isEntity) return const [];
  final raw = p.entityDetails?['seniorManagement'];
  if (raw is! List) return const [];
  final rows = <(String, String)>[];
  for (final entry in raw) {
    if (entry is! Map) continue;
    final map = entry.cast<String, dynamic>();
    final designation = (map['designation'] as String?)?.trim() ?? '';
    final fullName = (map['fullName'] as String?)?.trim() ?? '';
    if (fullName.isEmpty) continue;
    final nationality = (map['nationality'] as String?)?.trim() ?? '';
    final idMasked = (map['idNumberMasked'] as String?)?.trim() ?? '';
    final detail = [
      fullName,
      if (nationality.isNotEmpty) nationality,
      if (idMasked.isNotEmpty) idMasked,
    ].join(', ');
    rows.add((designation.isNotEmpty ? designation : 'Manager', detail));
  }
  return rows;
}

List<(String, String)> _onBehalfOfRows(Map<String, dynamic>? details) {
  if (details == null || details.isEmpty) return const [];
  final name = (details['name'] as String?)?.trim();
  final entityName = (details['entityName'] as String?)?.trim();
  final regMasked = (details['registrationNumberMasked'] as String?)?.trim();
  final idLast4 = (details['idNumberLast4'] as String?)?.trim();
  final nationality = (details['nationality'] as String?)?.trim();
  final address = (details['address'] as String?)?.trim();
  final occupation = (details['occupation'] as String?)?.trim();
  final notes = (details['notes'] as String?)?.trim();
  final authorised = details['authorised'] as bool?;
  return [
    if (name != null && name.isNotEmpty) ('Principal name', name),
    if (entityName != null && entityName.isNotEmpty) ('Principal entity', entityName),
    if (regMasked != null && regMasked.isNotEmpty)
      ('Principal reg. no.', regMasked)
    else if (idLast4 != null && idLast4.isNotEmpty)
      ('Principal ID', 'ends $idLast4'),
    if (nationality != null && nationality.isNotEmpty)
      ('Principal nationality', nationality),
    if (address != null && address.isNotEmpty) ('Principal address', address),
    if (occupation != null && occupation.isNotEmpty)
      ('Principal occupation', occupation),
    if (authorised != null) ('Authorisation', authorised ? 'Confirmed' : 'Not confirmed'),
    if (notes != null && notes.isNotEmpty) ('On-behalf notes', notes),
  ];
}

List<(String, String)> _particularsRows(CddParticulars p) {
  final onBehalf = p.actingCapacity != 'SELF'
      ? _onBehalfOfRows(p.onBehalfOfDetails)
      : const <(String, String)>[];
  if (p.isEntity) {
    final e = p.entityDetails;
    final entityName = (e?['entityName'] as String?)?.trim();
    final country = (e?['countryOfIncorporation'] as String?)?.trim();
    final incDate = (e?['incorporationDate'] as String?)?.trim();
    final entityType = _entityTypeLabel(
      e?['entityType'] as String?,
      e?['entityTypeOther'] as String?,
    );
    final regAddress = (e?['registeredAddress'] as String?)?.trim();
    final bizAddress = (e?['principalBusinessAddress'] as String?)?.trim();
    final telephone = (e?['telephone'] as String?)?.trim();
    final email = (e?['email'] as String?)?.trim();
    final activity = (e?['businessActivity'] as String?)?.trim() ?? p.occupation?.trim();
    final repName = (e?['representativeName'] as String?)?.trim();
    final repAuthorised = e?['representativeAuthorised'] as bool? ?? false;
    final repSummary = repName != null && repName.isNotEmpty
        ? (repAuthorised ? '$repName (authorised)' : repName)
        : (repAuthorised ? 'Authorised' : null);
    return [
      ('Entity name', (entityName != null && entityName.isNotEmpty) ? entityName : p.legalName),
      ('UEN / Reg. No.', p.idNumber),
      ('Country of incorporation', (country != null && country.isNotEmpty) ? country : p.nationality),
      if (incDate != null && incDate.isNotEmpty) ('Incorporation date', _tryFormatDate(incDate)),
      if (entityType.isNotEmpty) ('Entity type', entityType),
      ('Registered address', (regAddress != null && regAddress.isNotEmpty) ? regAddress : p.address),
      if (bizAddress != null && bizAddress.isNotEmpty) ('Business address', bizAddress),
      if (telephone != null && telephone.isNotEmpty) ('Telephone', telephone),
      if (email != null && email.isNotEmpty) ('Email', email),
      if (activity != null && activity.isNotEmpty) ('Business activity', activity),
      if (repSummary != null) ('Authorised representative', repSummary),
      ...onBehalf,
      ('Public position', p.pepDeclared ? p.pepDetails ?? 'Declared' : 'None declared'),
    ];
  }
  return [
    ('Name', p.legalName),
    (_cddIdTypeLabel(p.idType), p.idNumber),
    ('Nationality', p.nationality),
    if (p.dateOfBirth case final born?) ('Date of birth', _tryFormatDate(born)),
    ('Address', p.address),
    if (p.occupation != null && p.occupation!.trim().isNotEmpty)
      ('Occupation', p.occupation!.trim()),
    if (p.actingCapacity != 'SELF')
      (
        'Acting on behalf of',
        p.actingCapacity == 'ON_BEHALF_OF_ENTITY'
            ? 'Company or entity'
            : 'Another individual',
      ),
    ...onBehalf,
    ('Public position', p.pepDeclared ? p.pepDetails ?? 'Declared' : 'None declared'),
  ];
}

String _dateTime(DateTime value) {
  final local = value.toLocal();
  final hour = local.hour % 12 == 0 ? 12 : local.hour % 12;
  final minute = local.minute.toString().padLeft(2, '0');
  return '${_date(local)}, $hour:$minute ${local.hour < 12 ? 'am' : 'pm'}';
}

String _date(DateTime value) {
  final local = value.toLocal();
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return '${local.day} ${months[local.month - 1]} ${local.year}';
}

class _Facts extends StatelessWidget {
  const _Facts({required this.rows});

  final List<(String, String)> rows;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return Card(
      margin: EdgeInsets.zero,
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          children: [
            for (final (label, value) in rows)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 4),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    SizedBox(width: 120, child: Text(label, style: text.bodySmall)),
                    Expanded(child: Text(value, style: text.bodyMedium)),
                  ],
                ),
              ),
          ],
        ),
      ),
    );
  }
}

class _MatchCard extends StatelessWidget {
  const _MatchCard({
    required this.match,
    required this.onDecide,
    this.subjectLabel,
  });

  final CddMatch match;
  final VoidCallback? onDecide;
  final String? subjectLabel;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final list = switch (match.source) {
      'SG' => 'Singapore designations',
      'PEP' => 'Politically exposed person, Dilisense',
      _ => 'UN sanctions list',
    };
    return Card(
      margin: EdgeInsets.zero,
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (subjectLabel case final label?) ...[
              Text(
                label,
                style: text.labelMedium?.copyWith(
                  color: context.kivilo.inkSecondary,
                  fontWeight: FontWeight.w600,
                ),
              ),
              const SizedBox(height: 6),
            ],
            KiviloEyebrow(switch (match.decision) {
              'CONFIRMED_MATCH' => match.pep ? 'Confirmed PEP' : 'Confirmed match',
              'NOT_A_MATCH' => 'Not the same person',
              _ => '${match.pep ? 'Possible PEP' : 'Possible match'}, ${(match.score * 100).round()}%',
            }),
            const SizedBox(height: 8),
            Text(match.matchedName, style: text.titleMedium),
            const SizedBox(height: 4),
            Text(match.pep ? list : '$list, ${match.reference}', style: text.bodySmall),
            if (match.positions.isNotEmpty) ...[
              const SizedBox(height: 4),
              Text(match.positions.join('\n'), style: text.bodySmall),
            ],
            if (_listedFacts(match) case final facts?) ...[
              const SizedBox(height: 4),
              Text(facts, style: text.bodySmall),
            ],
            if (match.listedNames.length > 1) ...[
              const SizedBox(height: 4),
              Text('Also listed as ${match.listedNames.where((name) => name != match.matchedName).join('; ')}', style: text.bodySmall),
            ],
            const SizedBox(height: 12),
            if (match.decision != null)
              Text('Your reason: ${match.reason}', style: text.bodyMedium)
            else
              FilledButton(onPressed: onDecide, child: const Text('Decide')),
          ],
        ),
      ),
    );
  }
}

String? _listedFacts(CddMatch match) {
  final facts = [
    if (match.birthYears.isNotEmpty) 'Born ${match.birthYears.join(' or ')}',
    ...match.nationalities,
  ];
  return facts.isEmpty ? null : facts.join(', ');
}

class _DecisionDrawer extends StatefulWidget {
  const _DecisionDrawer({required this.match, required this.subject});

  final CddMatch match;
  final CddScreeningSubject subject;

  @override
  State<_DecisionDrawer> createState() => _DecisionDrawerState();
}

class _DecisionDrawerState extends State<_DecisionDrawer> {
  final _reason = TextEditingController();
  bool? _confirmed;

  @override
  void dispose() {
    _reason.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final ready = _confirmed != null && _reason.text.trim().isNotEmpty;
    final match = widget.match;
    final subject = widget.subject;
    final born = subject.dateOfBirth == null ? null : _tryFormatDate(subject.dateOfBirth!);
    final cards = [
      _Compared(
        label: subject.label,
        name: subject.name,
        facts: [
          if (born != null) 'Born $born',
          if (subject.nationality != null && subject.nationality!.isNotEmpty)
            subject.nationality!,
        ],
      ),
      _Compared(
        label: switch (match.source) {
          'SG' => 'Singapore list',
          'PEP' => 'PEP record',
          _ => 'UN list',
        },
        name: match.matchedName,
        facts: [
          if (match.birthYears.isNotEmpty) 'Born ${match.birthYears.join(' or ')}',
          if (match.nationalities.isNotEmpty) match.nationalities.join(', '),
          match.reference,
        ],
        listed: true,
      ),
    ];
    final title = subject.isBeneficialOwner
        ? 'Is this the beneficial owner?'
        : subject.label == 'Entity'
        ? 'Is this the entity?'
        : 'Is this your client?';
    final intro = subject.isBeneficialOwner
        ? 'Compare the beneficial owner with the listed person. Your decision and reason are recorded and cannot be changed.'
        : 'Compare your client with the listed person. Your decision and reason are recorded and cannot be changed.';
    return KiviloDrawer(
      title: Text(title),
      content: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(intro, style: text.bodyMedium),
          const SizedBox(height: 16),
          // Side by side while both fit; stacked when large text would squeeze them.
          if (MediaQuery.textScalerOf(context).scale(16) > 20)
            ...[cards[0], const SizedBox(height: 8), cards[1]]
          else
            IntrinsicHeight(
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Expanded(child: cards[0]),
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 6),
                    child: Center(child: Text('vs', style: TextStyle(color: context.kivilo.inkSubtle, fontWeight: FontWeight.w600))),
                  ),
                  Expanded(child: cards[1]),
                ],
              ),
            ),
          const SizedBox(height: 20),
          KiviloSegmentedControl<bool>(
            value: _confirmed,
            allowEmptySelection: true,
            options: const [
              KiviloSegmentOption(value: false, label: 'No'),
              KiviloSegmentOption(value: true, label: 'Yes'),
            ],
            onChanged: (value) => setState(() => _confirmed = value),
          ),
          if (_confirmed == true) ...[
            const SizedBox(height: 12),
            match.pep
                ? const KiviloNotice(
                    tone: KiviloTone.warning,
                    child: Text('The client is then higher risk. The risk assessment will ask where their funds come from.'),
                  )
                : const KiviloNotice(
                    tone: KiviloTone.error,
                    child: Text('This stops the deal. You must not tell the client, and must report it.'),
                  ),
          ],
          const SizedBox(height: 16),
          TextField(
            controller: _reason,
            minLines: 2,
            maxLines: 5,
            onChanged: (_) => setState(() {}),
            decoration: const InputDecoration(
              labelText: 'Reason',
              hintText: 'For example: different date of birth and nationality',
              alignLabelWithHint: true,
            ),
          ),
        ],
      ),
      actions: [
        TextButton(onPressed: () => Navigator.of(context).pop(), child: const Text('Cancel')),
        FilledButton(
          style: _confirmed == true ? kiviloDangerFilled : null,
          onPressed: ready
              ? () => Navigator.of(context).pop((confirmed: _confirmed!, reason: _reason.text.trim()))
              : null,
          child: const Text('Record'),
        ),
      ],
    );
  }
}

class _MismatchDrawer extends StatefulWidget {
  const _MismatchDrawer();

  @override
  State<_MismatchDrawer> createState() => _MismatchDrawerState();
}

class _MismatchDrawerState extends State<_MismatchDrawer> {
  final _reason = TextEditingController();

  @override
  void dispose() {
    _reason.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => KiviloDrawer(
    title: const Text('What doesn’t match?'),
    content: TextField(
      controller: _reason,
      autofocus: true,
      minLines: 2,
      maxLines: 4,
      onChanged: (_) => setState(() {}),
      decoration: const InputDecoration(
        labelText: 'Reason',
        hintText: 'For example: the date of birth on the card is different',
        alignLabelWithHint: true,
      ),
    ),
    actions: [
      TextButton(onPressed: () => Navigator.of(context).pop(), child: const Text('Cancel')),
      FilledButton(
        onPressed: _reason.text.trim().isEmpty ? null : () => Navigator.of(context).pop(_reason.text.trim()),
        child: const Text('Continue'),
      ),
    ],
  );
}

class _ApproveHighRiskDrawer extends StatefulWidget {
  const _ApproveHighRiskDrawer({
    this.isSoleProprietor = false,
    this.resRecommendation,
    this.resRecommendationReason,
  });

  final bool isSoleProprietor;
  final String? resRecommendation;
  final String? resRecommendationReason;

  @override
  State<_ApproveHighRiskDrawer> createState() => _ApproveHighRiskDrawerState();
}

class _ApproveHighRiskDrawerState extends State<_ApproveHighRiskDrawer> {
  late final _designation = TextEditingController(
    text: widget.isSoleProprietor
        ? 'Sole Proprietor / Designated Officer'
        : 'Key Executive Officer',
  );
  final _reason = TextEditingController();
  bool _approved = true;

  bool get _alignsWithRes => switch (widget.resRecommendation) {
    'RECOMMENDED' => _approved,
    'NOT_RECOMMENDED' => !_approved,
    _ => true,
  };

  bool get _reasonRequired => !_approved || !_alignsWithRes;

  @override
  void dispose() {
    _designation.dispose();
    _reason.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final recLabel = switch (widget.resRecommendation) {
      'RECOMMENDED' => 'Recommended to proceed',
      'NOT_RECOMMENDED' => 'Not recommended to proceed',
      _ => null,
    };
    final canSubmit = !_reasonRequired || _reason.text.trim().isNotEmpty;
    return KiviloDrawer(
      title: const Text('Higher-risk decision'),
      content: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            'Record sole proprietor, designated officer, or agency manager decision under CEA Form C / Form U6 Section D.',
            style: text.bodyMedium,
          ),
          if (recLabel != null) ...[
            const SizedBox(height: 12),
            KiviloNotice(
              tone: widget.resRecommendation == 'NOT_RECOMMENDED'
                  ? KiviloTone.warning
                  : KiviloTone.info,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text('RES recommendation: $recLabel', style: text.titleSmall),
                  if (widget.resRecommendationReason != null &&
                      widget.resRecommendationReason!.trim().isNotEmpty) ...[
                    const SizedBox(height: 4),
                    Text(
                      widget.resRecommendationReason!.trim(),
                      style: text.bodySmall,
                    ),
                  ],
                ],
              ),
            ),
          ],
          const SizedBox(height: 14),
          KiviloSegmentedControl<bool>(
            value: _approved,
            options: const [
              KiviloSegmentOption(value: true, label: 'Approve to proceed'),
              KiviloSegmentOption(value: false, label: 'Do not approve'),
            ],
            onChanged: (value) {
              if (value != null) setState(() => _approved = value);
            },
          ),
          if (!_alignsWithRes) ...[
            const SizedBox(height: 10),
            const KiviloNotice(
              tone: KiviloTone.warning,
              child: Text(
                'This decision differs from the RES recommendation. Record your reason below.',
              ),
            ),
          ],
          const SizedBox(height: 14),
          TextField(
            controller: _designation,
            textCapitalization: TextCapitalization.words,
            decoration: const InputDecoration(labelText: 'Approver designation'),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _reason,
            minLines: 2,
            maxLines: 4,
            onChanged: (_) => setState(() {}),
            decoration: InputDecoration(
              labelText: _reasonRequired
                  ? 'Reason (required)'
                  : 'Approval remarks (optional)',
              hintText: _approved
                  ? 'For example: source of funds verified'
                  : 'Explain why this case is not approved',
              alignLabelWithHint: true,
            ),
          ),
        ],
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: const Text('Cancel'),
        ),
        FilledButton(
          style: _approved ? null : kiviloDangerFilled,
          onPressed: canSubmit
              ? () => Navigator.of(context).pop((
                  approved: _approved,
                  alignsWithResRecommendation: _alignsWithRes,
                  designation: _designation.text.trim().isEmpty
                      ? null
                      : _designation.text.trim(),
                  reason: _reason.text.trim().isEmpty
                      ? null
                      : _reason.text.trim(),
                ))
              : null,
          child: Text(_approved ? 'Approve' : 'Do not approve'),
        ),
      ],
    );
  }
}

class _Compared extends StatelessWidget {
  const _Compared({required this.label, required this.name, required this.facts, this.listed = false});

  final String label;
  final String name;
  final List<String> facts;
  final bool listed;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final dark = Theme.of(context).brightness == Brightness.dark;
    final text = Theme.of(context).textTheme;
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: listed ? kivilo.redSoft : kivilo.surfaceRaised,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(
          color: listed
              ? (dark ? Colors.transparent : KiviloColors.redBorder)
              : kivilo.hairline,
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label, style: text.labelMedium?.copyWith(color: listed ? kivilo.red : kivilo.inkSecondary)),
          const SizedBox(height: 6),
          Text(name, style: text.titleSmall),
          for (final fact in facts) ...[const SizedBox(height: 3), Text(fact, style: text.bodySmall)],
        ],
      ),
    );
  }
}

class CddParticularsScreen extends StatefulWidget {
  const CddParticularsScreen({super.key, required this.caseId, required this.clientName, this.api});

  final String caseId;
  final String clientName;
  final Api? api;

  @override
  State<CddParticularsScreen> createState() => _CddParticularsScreenState();
}

class _CddParticularsScreenState extends State<CddParticularsScreen> {
  late final _api = widget.api ?? Api();
  late final _name = TextEditingController(text: widget.clientName);
  final _idNumber = TextEditingController();
  final _nationality = TextEditingController();
  String? _country;
  ParticularsProblem? _problem;
  final _address = TextEditingController();
  final _occupation = TextEditingController();
  final _pepDetails = TextEditingController();
  final _born = TextEditingController();
  String _idType = 'NRIC';
  String _actingCapacity = 'SELF';
  DateTime? _dateOfBirth;
  bool _pep = false;
  bool _sighted = false;
  bool _saving = false;

  String? get _idProblem => _idNumber.text.trim().isEmpty ? null : idNumberProblem(_idType, _idNumber.text);
  String? _error;

  @override
  void dispose() {
    for (final controller in [
      _name,
      _idNumber,
      _nationality,
      _address,
      _occupation,
      _pepDetails,
      _born,
    ]) {
      controller.dispose();
    }
    super.dispose();
  }

  Future<void> _pickDate() async {
    final picked = await showDatePicker(
      context: context,
      initialDate: _dateOfBirth ?? DateTime(1985),
      firstDate: DateTime(1900),
      lastDate: DateTime.now(),
      helpText: 'Date of birth, as on the ID',
    );
    if (picked == null) return;
    _dateOfBirth = picked;
    _born.text = _date(picked);
    _clear('dateOfBirth');
  }

  Future<void> _pickCountry() async {
    final picked = await Navigator.of(context).push<String>(
      MaterialPageRoute(builder: (_) => _CountryPicker(selected: _country)),
    );
    if (picked == null) return;
    _country = picked;
    _nationality.text = picked;
    _clear('nationality');
  }

  /// Editing the field a problem was on clears it; the next Save checks again.
  void _clear(String field) {
    if (_problem?.field == field) setState(() => _problem = null);
  }

  String? _errorFor(String field) => _problem?.field == field ? _problem!.message : null;

  Future<void> _save() async {
    final born = _dateOfBirth;
    // The same rules the server applies; anything that cannot be right is fixed here first.
    final problem = particularsProblem(
      legalName: _name.text,
      idType: _idType,
      idNumber: _idNumber.text.trim().isEmpty ? '' : _idNumber.text,
      nationality: _country,
      dateOfBirth: born,
      address: _address.text,
      pepDeclared: _pep,
      pepDetails: _pepDetails.text,
    );
    if (problem != null || born == null) {
      setState(() {
        _problem = problem;
        _error = problem?.message;
      });
      return;
    }
    setState(() {
      _problem = null;
      _saving = true;
      _error = null;
    });
    try {
      final occupation = _occupation.text.trim();
      await _api.submitParticularsInPerson(widget.caseId, {
        'legalName': _name.text.trim(),
        'idType': _idType,
        'idNumber': normalizeIdNumber(_idNumber.text),
        'nationality': _country,
        'dateOfBirth': '${born.year.toString().padLeft(4, '0')}-${born.month.toString().padLeft(2, '0')}-${born.day.toString().padLeft(2, '0')}',
        'address': _address.text.trim(),
        if (occupation.isNotEmpty) 'occupation': occupation,
        if (_actingCapacity != 'SELF') 'actingCapacity': _actingCapacity,
        'pepDeclared': _pep,
        'pepDetails': _pep ? _pepDetails.text.trim() : null,
      });
      if (mounted) Navigator.of(context).pop(true);
    } catch (error) {
      if (mounted) setState(() => _error = plainError(error));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return Scaffold(
      appBar: AppBar(title: const Text('Fill in together')),
      body: KiviloContent(
        maxWidth: 720,
        child: SingleChildScrollView(
          padding: kiviloScreenPadding,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
            Text(
              'Copy the details from the client’s original ID while they are with you.',
              style: text.bodyMedium,
            ),
            const SizedBox(height: 16),
            TextField(
              controller: _name,
              textCapitalization: TextCapitalization.words,
              onChanged: (_) => _clear('legalName'),
              decoration: InputDecoration(labelText: 'Full name, as on the ID', errorText: _errorFor('legalName'), errorMaxLines: 2),
            ),
            const SizedBox(height: 16),
            KiviloSegmentedControl<String>(
              value: _idType,
              options: const [
                KiviloSegmentOption(value: 'NRIC', label: 'NRIC'),
                KiviloSegmentOption(value: 'FIN', label: 'FIN'),
                KiviloSegmentOption(value: 'PASSPORT', label: 'Passport'),
              ],
              onChanged: (value) => setState(() {
                _idType = value!;
                if (_problem?.field == 'idNumber') _problem = null;
              }),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _idNumber,
              textCapitalization: TextCapitalization.characters,
              autocorrect: false,
              onChanged: (_) => setState(() {
                if (_problem?.field == 'idNumber') _problem = null;
              }),
              decoration: InputDecoration(
                labelText: 'ID number',
                // A complete NRIC or FIN is nine characters; judge it once it could be one.
                errorText: _errorFor('idNumber') ??
                    (_idProblem != null && normalizeIdNumber(_idNumber.text).length >= 9 ? _idProblem : null),
                errorMaxLines: 2,
                suffixIcon: _idNumber.text.trim().isNotEmpty && _idProblem == null && _errorFor('idNumber') == null
                    ? Icon(Icons.check_rounded, color: context.kivilo.green)
                    : null,
              ),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _nationality,
              readOnly: true,
              onTap: _pickCountry,
              decoration: InputDecoration(
                labelText: 'Nationality',
                errorText: _errorFor('nationality'),
                suffixIcon: const Icon(Icons.chevron_right),
              ),
            ),
            const SizedBox(height: 12),
            TextField(
              readOnly: true,
              onTap: _pickDate,
              controller: _born,
              decoration: InputDecoration(
                labelText: 'Date of birth',
                errorText: _errorFor('dateOfBirth'),
                errorMaxLines: 2,
                suffixIcon: const Icon(Icons.calendar_today_outlined, size: 18),
              ),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _address,
              minLines: 2,
              maxLines: 4,
              onChanged: (_) => _clear('address'),
              decoration: InputDecoration(
                labelText: 'Residential address',
                hintText: 'Blk 231 Bishan Street 23, #10-120, Singapore 570231',
                errorText: _errorFor('address'),
                errorMaxLines: 2,
                alignLabelWithHint: true,
              ),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _occupation,
              textCapitalization: TextCapitalization.words,
              decoration: const InputDecoration(
                labelText: 'Occupation (optional)',
                hintText: 'For example: Software Engineer',
              ),
            ),
            const SizedBox(height: 12),
            KiviloSelectField<String>(
              label: 'Acting on behalf of',
              value: _actingCapacity,
              options: const [
                KiviloSelectOption(value: 'SELF', label: 'Self'),
                KiviloSelectOption(
                  value: 'ON_BEHALF_OF_INDIVIDUAL',
                  label: 'Another individual',
                ),
                KiviloSelectOption(
                  value: 'ON_BEHALF_OF_ENTITY',
                  label: 'Company or entity',
                ),
              ],
              onChanged: (value) => setState(() => _actingCapacity = value),
            ),
            const SizedBox(height: 20),
            Text(
              'Does the client, or a close family member or associate, hold or have held a '
              'prominent public position?',
              style: text.titleSmall,
            ),
            const SizedBox(height: 8),
            KiviloSegmentedControl<bool>(
              value: _pep,
              options: const [
                KiviloSegmentOption(value: false, label: 'No'),
                KiviloSegmentOption(value: true, label: 'Yes'),
              ],
              onChanged: (value) => setState(() => _pep = value!),
            ),
            if (_pep) ...[
              const SizedBox(height: 12),
              TextField(
                controller: _pepDetails,
                minLines: 2,
                maxLines: 4,
                onChanged: (_) => _clear('pepDetails'),
                decoration: InputDecoration(
                  labelText: 'Which position, and who holds it',
                  errorText: _errorFor('pepDetails'),
                  alignLabelWithHint: true,
                ),
              ),
            ],
            if (_error != null) ...[
              const SizedBox(height: 16),
              KiviloNotice(tone: KiviloTone.error, child: Text(_error!)),
            ],
            const SizedBox(height: 20),
            Material(
              color: _sighted ? context.kivilo.roseBlush : context.kivilo.surfaceRaised,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(14),
                side: BorderSide(
                  color: _sighted
                      ? (Theme.of(context).brightness == Brightness.dark
                            ? context.kivilo.accent.withValues(alpha: 0.5)
                            : KiviloColors.pinkBorder)
                      : context.kivilo.hairline,
                ),
              ),
              child: InkWell(
                borderRadius: BorderRadius.circular(14),
                onTap: () => setState(() => _sighted = !_sighted),
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(4, 8, 14, 8),
                  child: Row(
                    children: [
                      Checkbox(value: _sighted, onChanged: (value) => setState(() => _sighted = value!)),
                      Expanded(
                        child: Text(
                          'The client’s original ID is in front of me, and these details match it.',
                          style: text.bodyMedium,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
            const SizedBox(height: 16),
            FilledButton(
              onPressed: _saving || !_sighted ? null : _save,
              child: Text(_saving ? 'Saving…' : 'Save particulars'),
            ),
          ],
          ),
        ),
      ),
    );
  }
}

class _Summary extends StatelessWidget {
  const _Summary({required this.item, required this.done});

  final CddCase item;
  final int done;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final complete = item.status == 'COMPLETE';
    return Card(
      margin: EdgeInsets.zero,
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Container(
                  width: 48,
                  height: 48,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: complete ? kivilo.greenSoft : kivilo.roseBlush,
                    borderRadius: BorderRadius.circular(14),
                  ),
                  child: Text(
                    _clientInitial(item.clientName),
                    style: text.titleLarge?.copyWith(color: complete ? kivilo.green : kivilo.accent),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(item.clientName, style: text.titleLarge),
                      const SizedBox(height: 2),
                      Text('${_role(item.clientRole)}, ${_statusLabels[item.status] ?? item.status}', style: text.bodySmall),
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 16),
            Row(
              children: [
                Expanded(child: Text(complete ? 'All 5 steps done' : '$done of 5 steps done', style: text.labelLarge)),
                const SizedBox(width: 8),
                Text(item.reference, style: text.bodySmall?.copyWith(color: kivilo.inkSubtle)),
              ],
            ),
            const SizedBox(height: 8),
            ClipRRect(
              borderRadius: BorderRadius.circular(4),
              child: LinearProgressIndicator(
                value: done / 5,
                minHeight: 6,
                backgroundColor: kivilo.hairline,
                color: complete ? kivilo.green : kivilo.accent,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

enum _StepState { done, current, pending, failed }

/// One row of the case's progress: a marker, the line joining it to the next, and the
/// step's action underneath while it is the one to do.
class _Step extends StatelessWidget {
  const _Step({
    required this.icon,
    required this.title,
    required this.state,
    required this.status,
    this.children = const [],
    this.last = false,
  });

  final IconData icon;
  final String title;
  final _StepState state;
  final String status;
  final List<Widget> children;
  final bool last;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final dark = Theme.of(context).brightness == Brightness.dark;
    final text = Theme.of(context).textTheme;
    final (fill, ink, statusInk) = switch (state) {
      _StepState.done => (kivilo.greenSoft, kivilo.green, kivilo.green),
      _StepState.current => (kivilo.roseBlush, kivilo.accent, kivilo.accent),
      _StepState.failed => (kivilo.redSoft, kivilo.red, kivilo.red),
      _StepState.pending => (kivilo.surfaceRaised, kivilo.inkSubtle, kivilo.inkSecondary),
    };
    return Stack(
      children: [
        if (!last)
          Positioned(
            left: 19,
            top: 44,
            bottom: 0,
            width: 2,
            child: ColoredBox(
              color: state == _StepState.done
                  ? (dark
                        ? kivilo.green.withValues(alpha: 0.45)
                        : KiviloColors.greenBorder)
                  : kivilo.hairline,
            ),
          ),
        Padding(
          padding: EdgeInsets.only(left: 54, top: 9, bottom: last ? 12 : 22),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                title,
                style: text.titleMedium?.copyWith(
                  color: state == _StepState.pending ? kivilo.inkSecondary : kivilo.ink,
                ),
              ),
              const SizedBox(height: 3),
              Text(status, style: text.bodySmall?.copyWith(color: statusInk)),
              if (children.isNotEmpty) ...[const SizedBox(height: 12), ...children],
            ],
          ),
        ),
        Positioned(
          left: 0,
          top: 0,
          child: Container(
            width: 40,
            height: 40,
            decoration: BoxDecoration(
              color: fill,
              shape: BoxShape.circle,
              border: state == _StepState.current
                  ? Border.all(
                      color: dark
                          ? kivilo.accent.withValues(alpha: 0.55)
                          : KiviloColors.pinkBorder,
                      width: 2,
                    )
                  : null,
            ),
            child: Icon(
              switch (state) {
                _StepState.done => Icons.check_rounded,
                _StepState.failed => Icons.error_outline,
                _ => icon,
              },
              size: 20,
              color: ink,
            ),
          ),
        ),
      ],
    );
  }
}

/// The risk checklist the server sent with the case, answered yes or no. A yes asks
/// where the client's funds come from; the server decides the level and refuses without it.
class CddRiskScreen extends StatefulWidget {
  const CddRiskScreen({super.key, required this.item, this.api});

  final CddCase item;
  final Api? api;

  @override
  State<CddRiskScreen> createState() => _CddRiskScreenState();
}

class _CddRiskScreenState extends State<CddRiskScreen> {
  late final _api = widget.api ?? Api();

  /// Locked to Yes whenever a PEP match was confirmed or PEP was declared by the client
  /// or any beneficial owner.
  late final bool _pepLocked =
      widget.item.hasConfirmedPep ||
      widget.item.particulars?.pepDeclared == true ||
      widget.item.beneficialOwners.any((bo) => bo.pepDeclared);

  late final Map<String, bool?> _answers = {
    for (final question in widget.item.riskQuestions)
      question.key: question.key == 'pep' && _pepLocked
          ? true
          : widget.item.riskAnswers[question.key] as bool?,
  };

  late final _funds = TextEditingController(
    text: widget.item.riskAnswers['sourceOfFunds'] as String? ?? '',
  );

  // Section 2: CEA Annex A 29 Red Flag Indicators
  late final Map<String, bool> _redFlagIndicators = {
    for (final entry
        in ((widget.item.riskRedFlags?['indicators'] as Map?) ?? const {})
            .entries)
      if (entry.key is String && entry.value is bool)
        entry.key as String: entry.value as bool,
  };
  bool _redFlagsExpanded = false;
  late bool _strConsidered =
      widget.item.riskRedFlags?['strConsidered'] as bool? ?? false;
  late bool _strFiled =
      widget.item.riskRedFlags?['strFiled'] as bool? ?? false;
  late final _riskConclusion = TextEditingController(
    text: widget.item.riskRedFlags?['riskConclusion'] as String? ?? '',
  );

  // Section 3: Form C / Form U6 Enhanced CDD
  late String? _transactionPurpose =
      widget.item.riskEnhancedDetails?['transactionPurpose'] as String?;
  late final _transactionPurposeOther = TextEditingController(
    text:
        widget.item.riskEnhancedDetails?['transactionPurposeOther']
            as String? ??
        '',
  );
  late final Set<String> _sofCategories = {
    for (final item
        in (widget.item.riskEnhancedDetails?['sourceOfFundsCategories']
                as List?) ??
            const [])
      if (item is String && item.trim().isNotEmpty) item,
  };
  late final _sofLoanInstitution = TextEditingController(
    text:
        widget.item.riskEnhancedDetails?['sourceOfFundsLoanInstitution']
            as String? ??
        '',
  );
  late final _sofOther = TextEditingController(
    text:
        widget.item.riskEnhancedDetails?['sourceOfFundsOther'] as String? ?? '',
  );
  late final Set<String> _sofDocuments = {
    for (final item
        in (widget.item.riskEnhancedDetails?['sourceOfFundsDocuments']
                as List?) ??
            const [])
      if (item is String && item.trim().isNotEmpty) item,
  };
  late final Set<String> _sowCategories = {
    for (final item
        in (widget.item.riskEnhancedDetails?['sourceOfWealthCategories']
                as List?) ??
            const [])
      if (item is String && item.trim().isNotEmpty) item,
  };
  late final _estimatedNetWorth = TextEditingController(
    text:
        widget.item.riskEnhancedDetails?['estimatedNetWorth'] as String? ?? '',
  );
  late final Set<String> _sowDocuments = {
    for (final item
        in (widget.item.riskEnhancedDetails?['sourceOfWealthDocuments']
                as List?) ??
            const [])
      if (item is String && item.trim().isNotEmpty) item,
  };
  late final _highRiskBasis = TextEditingController(
    text: widget.item.riskEnhancedDetails?['highRiskBasis'] as String? ?? '',
  );
  late String? _resRecommendation =
      widget.item.riskEnhancedDetails?['resRecommendation'] as String?;
  late final _resRecommendationReason = TextEditingController(
    text:
        widget.item.riskEnhancedDetails?['resRecommendationReason']
            as String? ??
        '',
  );

  // Section 4: Form D Ongoing Due Diligence (renewals)
  late final _natureOfRelationship = TextEditingController(
    text:
        widget.item.riskOngoingReview?['natureOfRelationship'] as String? ?? '',
  );
  late bool? _informationStillCurrent =
      widget.item.riskOngoingReview?['informationStillCurrent'] as bool?;
  late bool? _transactionsConsistent =
      widget.item.riskOngoingReview?['transactionsConsistent'] as bool?;
  late String? _resFollowUpAction =
      widget.item.riskOngoingReview?['resFollowUpAction'] as String?;
  late final _resFollowUpDetails = TextEditingController(
    text:
        widget.item.riskOngoingReview?['resFollowUpDetails'] as String? ?? '',
  );

  bool _saving = false;
  String? _error;

  @override
  void dispose() {
    for (final controller in [
      _funds,
      _riskConclusion,
      _transactionPurposeOther,
      _sofLoanInstitution,
      _sofOther,
      _estimatedNetWorth,
      _highRiskBasis,
      _resRecommendationReason,
      _natureOfRelationship,
      _resFollowUpDetails,
    ]) {
      controller.dispose();
    }
    super.dispose();
  }

  bool get _anyRedFlagYes => _redFlagIndicators.values.any((flag) => flag);
  int get _flaggedRedFlagCount =>
      _redFlagIndicators.values.where((flag) => flag).length;
  bool get _higher =>
      _answers.values.any((answer) => answer == true) || _anyRedFlagYes;
  bool get _answered => _answers.values.every((answer) => answer != null);
  bool get _hasFunds =>
      _funds.text.trim().isNotEmpty || _sofCategories.isNotEmpty;
  bool get _isUcp => widget.item.partyRelation == 'UNREPRESENTED_COUNTERPARTY';
  bool get _isRenewal => widget.item.renewedFromCaseId != null;

  String get _pepLockedMessage {
    if (widget.item.hasConfirmedPep) {
      return 'Locked to Yes because you confirmed a PEP match during screening.';
    }
    if (widget.item.particulars?.pepDeclared == true) {
      return 'Locked to Yes because the client declared a PEP status.';
    }
    return 'Locked to Yes because a beneficial owner declared a PEP status.';
  }

  void _markAllRedFlagsNo() {
    setState(() {
      for (final indicator in cddRedFlagIndicators) {
        _redFlagIndicators[indicator.code] = false;
      }
      _strConsidered = false;
      _strFiled = false;
    });
  }

  Map<String, dynamic>? _buildRedFlagsPayload() {
    final conclusion = _riskConclusion.text.trim();
    if (_redFlagIndicators.isEmpty &&
        !_strConsidered &&
        !_strFiled &&
        conclusion.isEmpty) {
      return null;
    }
    return {
      if (_redFlagIndicators.isNotEmpty)
        'indicators': Map<String, bool>.from(_redFlagIndicators),
      if (_anyRedFlagYes || _strConsidered) 'strConsidered': _strConsidered,
      if (_strConsidered || _strFiled) 'strFiled': _strFiled,
      if (conclusion.isNotEmpty) 'riskConclusion': conclusion,
    };
  }

  Map<String, dynamic>? _buildEnhancedDetailsPayload() {
    if (!_higher) return null;
    final purposeOther = _transactionPurposeOther.text.trim();
    final loanInst = _sofLoanInstitution.text.trim();
    final sofOther = _sofOther.text.trim();
    final netWorth = _estimatedNetWorth.text.trim();
    final basis = _highRiskBasis.text.trim();
    final recReason = _resRecommendationReason.text.trim();
    final hasAny =
        _transactionPurpose != null ||
        purposeOther.isNotEmpty ||
        _sofCategories.isNotEmpty ||
        loanInst.isNotEmpty ||
        sofOther.isNotEmpty ||
        _sofDocuments.isNotEmpty ||
        _sowCategories.isNotEmpty ||
        netWorth.isNotEmpty ||
        _sowDocuments.isNotEmpty ||
        basis.isNotEmpty ||
        _resRecommendation != null ||
        recReason.isNotEmpty;
    if (!hasAny) return null;
    return {
      if (_transactionPurpose != null) 'transactionPurpose': _transactionPurpose,
      if (_transactionPurpose == 'OTHERS' && purposeOther.isNotEmpty)
        'transactionPurposeOther': purposeOther,
      if (_sofCategories.isNotEmpty)
        'sourceOfFundsCategories': _sofCategories.toList(),
      if (_sofCategories.contains('Loan / Financing') && loanInst.isNotEmpty)
        'sourceOfFundsLoanInstitution': loanInst,
      if (_sofCategories.contains('Others') && sofOther.isNotEmpty)
        'sourceOfFundsOther': sofOther,
      if (_sofDocuments.isNotEmpty)
        'sourceOfFundsDocuments': _sofDocuments.toList(),
      if (netWorth.isNotEmpty) 'estimatedNetWorth': netWorth,
      if (_sowCategories.isNotEmpty)
        'sourceOfWealthCategories': _sowCategories.toList(),
      if (_sowDocuments.isNotEmpty)
        'sourceOfWealthDocuments': _sowDocuments.toList(),
      if (basis.isNotEmpty) 'highRiskBasis': basis,
      if (_resRecommendation != null) 'resRecommendation': _resRecommendation,
      if (recReason.isNotEmpty) 'resRecommendationReason': recReason,
    };
  }

  Map<String, dynamic>? _buildOngoingReviewPayload() {
    if (!_isRenewal) return null;
    final nature = _natureOfRelationship.text.trim();
    final followUpDetails = _resFollowUpDetails.text.trim();
    final hasAny =
        nature.isNotEmpty ||
        _informationStillCurrent != null ||
        _transactionsConsistent != null ||
        _resFollowUpAction != null ||
        followUpDetails.isNotEmpty;
    if (!hasAny) return null;
    return {
      if (nature.isNotEmpty) 'natureOfRelationship': nature,
      if (_informationStillCurrent != null)
        'informationStillCurrent': _informationStillCurrent,
      if (_transactionsConsistent != null)
        'transactionsConsistent': _transactionsConsistent,
      if (_resFollowUpAction != null) 'resFollowUpAction': _resFollowUpAction,
      if (_resFollowUpAction == 'UPDATES_REQUIRED' &&
          followUpDetails.isNotEmpty)
        'resFollowUpDetails': followUpDetails,
    };
  }

  Future<void> _save() async {
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      final directFunds = _funds.text.trim();
      await _api.assessRisk(
        widget.item.id,
        {for (final entry in _answers.entries) entry.key: entry.value!},
        sourceOfFunds: _higher && directFunds.isNotEmpty ? directFunds : null,
        redFlags: _buildRedFlagsPayload(),
        enhancedDetails: _buildEnhancedDetailsPayload(),
        ongoingReview: _buildOngoingReviewPayload(),
      );
      if (mounted) Navigator.of(context).pop(true);
    } catch (error) {
      if (mounted) setState(() => _error = plainError(error));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Widget _chipGroup({
    required String title,
    required List<String> options,
    required Set<String> selected,
  }) {
    final text = Theme.of(context).textTheme;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(title, style: text.titleSmall),
        const SizedBox(height: 8),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            for (final option in options)
              ChoiceChip(
                label: Text(option),
                selected: selected.contains(option),
                showCheckmark: false,
                onSelected: _saving
                    ? null
                    : (picked) => setState(() {
                        if (picked) {
                          selected.add(option);
                        } else {
                          selected.remove(option);
                        }
                      }),
              ),
          ],
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final kivilo = context.kivilo;
    final reviewedCount = _redFlagIndicators.length;
    final redFlagSummary = reviewedCount == 0
        ? 'Not reviewed yet. Mark all 29 as No in one tap or review individually.'
        : _flaggedRedFlagCount > 0
        ? '$_flaggedRedFlagCount red ${_flaggedRedFlagCount == 1 ? 'flag' : 'flags'} selected ($reviewedCount of 29 reviewed).'
        : reviewedCount == cddRedFlagIndicators.length
        ? 'All 29 indicators reviewed: none flagged.'
        : '$reviewedCount of 29 indicators reviewed: none flagged.';

    return Scaffold(
      appBar: AppBar(title: const Text('Risk assessment')),
      body: KiviloContent(
        maxWidth: 720,
        child: SingleChildScrollView(
          padding: kiviloScreenPadding,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                'Answer for ${widget.item.clientName} and this deal. A yes to any question or red flag makes the '
                'client higher risk, and CEA then expects you to record enhanced due diligence.',
                style: text.bodyMedium,
              ),
              const SizedBox(height: 16),
              // Section 1: Core Risk Questions
              for (final (i, question) in widget.item.riskQuestions.indexed) ...[
                Builder(
                  builder: (context) {
                    final pepLocked = question.key == 'pep' && _pepLocked;
                    return Card(
                      margin: EdgeInsets.zero,
                      child: Padding(
                        padding: const EdgeInsets.all(16),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            KiviloEyebrow(
                              'Question ${i + 1} of ${widget.item.riskQuestions.length}',
                            ),
                            const SizedBox(height: 6),
                            Text(question.text, style: text.titleMedium),
                            if (question.help case final help?) ...[
                              const SizedBox(height: 4),
                              Text(help, style: text.bodySmall),
                            ],
                            const SizedBox(height: 12),
                            KiviloSegmentedControl<bool>(
                              value: _answers[question.key],
                              allowEmptySelection: !pepLocked,
                              options: const [
                                KiviloSegmentOption(value: false, label: 'No'),
                                KiviloSegmentOption(value: true, label: 'Yes'),
                              ],
                              onChanged: pepLocked
                                  ? null
                                  : (value) => setState(
                                      () => _answers[question.key] = value,
                                    ),
                            ),
                            if (pepLocked) ...[
                              const SizedBox(height: 8),
                              Text(_pepLockedMessage, style: text.bodySmall),
                            ],
                          ],
                        ),
                      ),
                    );
                  },
                ),
                const SizedBox(height: 12),
              ],

              // Section 2: CEA Annex A 29 Red Flag Indicators
              const SizedBox(height: 4),
              Card(
                margin: EdgeInsets.zero,
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Row(
                        children: [
                          Icon(
                            Icons.flag_outlined,
                            size: 20,
                            color: _anyRedFlagYes
                                ? kivilo.amber
                                : kivilo.inkSecondary,
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              'CEA Annex A red flag indicators (29)',
                              style: text.titleMedium,
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 6),
                      Text(
                        redFlagSummary,
                        style: text.bodySmall?.copyWith(
                          color: _anyRedFlagYes
                              ? kivilo.amber
                              : kivilo.inkSecondary,
                        ),
                      ),
                      const SizedBox(height: 12),
                      OutlinedButton.icon(
                        onPressed: _saving ? null : _markAllRedFlagsNo,
                        icon: const Icon(Icons.check_rounded, size: 18),
                        label: const Text('Mark all 29 indicators: No'),
                      ),
                      const SizedBox(height: 8),
                      InkWell(
                        borderRadius: BorderRadius.circular(12),
                        onTap: () => setState(
                          () => _redFlagsExpanded = !_redFlagsExpanded,
                        ),
                        child: Padding(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 4,
                            vertical: 10,
                          ),
                          child: Row(
                            children: [
                              Expanded(
                                child: Text(
                                  _redFlagsExpanded
                                      ? 'Hide 29 indicators'
                                      : 'Review all 29 indicators',
                                  style: text.labelLarge?.copyWith(
                                    color: kivilo.accent,
                                  ),
                                ),
                              ),
                              AnimatedRotation(
                                turns: _redFlagsExpanded ? 0.5 : 0,
                                duration: const Duration(milliseconds: 180),
                                child: Icon(
                                  Icons.keyboard_arrow_down_rounded,
                                  color: kivilo.accent,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                      if (_redFlagsExpanded) ...[
                        const SizedBox(height: 8),
                        for (final indicator in cddRedFlagIndicators) ...[
                          Divider(height: 16, color: kivilo.hairline),
                          Text(
                            '${indicator.no}. ${indicator.labelFor(widget.item.partyRelation)}',
                            style: text.bodyMedium,
                          ),
                          const SizedBox(height: 8),
                          Wrap(
                            spacing: 8,
                            runSpacing: 8,
                            children: [
                              ChoiceChip(
                                label: const Text('No'),
                                selected:
                                    _redFlagIndicators[indicator.code] == false,
                                onSelected: _saving
                                    ? null
                                    : (_) => setState(
                                        () => _redFlagIndicators[indicator
                                            .code] = false,
                                      ),
                              ),
                              ChoiceChip(
                                label: const Text('Yes'),
                                selected:
                                    _redFlagIndicators[indicator.code] == true,
                                onSelected: _saving
                                    ? null
                                    : (_) => setState(
                                        () => _redFlagIndicators[indicator
                                            .code] = true,
                                      ),
                              ),
                            ],
                          ),
                        ],
                      ],
                      if (_anyRedFlagYes) ...[
                        const SizedBox(height: 14),
                        const KiviloNotice(
                          tone: KiviloTone.warning,
                          child: Text(
                            'A red flag indicator is Yes. This case is higher risk, and you must consider whether to file a Suspicious Transaction Report (STR).',
                          ),
                        ),
                        const SizedBox(height: 8),
                        SwitchListTile.adaptive(
                          contentPadding: EdgeInsets.zero,
                          value: _strConsidered,
                          onChanged: _saving
                              ? null
                              : (v) => setState(() {
                                  _strConsidered = v;
                                  if (!v) _strFiled = false;
                                }),
                          title: const Text('STR considered'),
                        ),
                        if (_strConsidered)
                          SwitchListTile.adaptive(
                            contentPadding: EdgeInsets.zero,
                            value: _strFiled,
                            onChanged: _saving
                                ? null
                                : (v) => setState(() => _strFiled = v),
                            title: const Text('STR filed via SONAR'),
                          ),
                        const SizedBox(height: 8),
                        TextField(
                          controller: _riskConclusion,
                          enabled: !_saving,
                          minLines: 2,
                          maxLines: 4,
                          decoration: const InputDecoration(
                            labelText: 'Reasons for risk conclusion',
                            hintText:
                                'Summarise why the indicator applies and what checks you did',
                            alignLabelWithHint: true,
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 14),

              if (_answered || _anyRedFlagYes)
                KiviloNotice(
                  tone: _higher ? KiviloTone.warning : KiviloTone.success,
                  child: Text(
                    _higher ? 'Higher risk' : 'Standard risk',
                    style: text.titleSmall,
                  ),
                ),

              // Section 3: Form C / Form U6 Enhanced CDD (auto-shown when Higher Risk)
              if (_higher) ...[
                const SizedBox(height: 12),
                TextField(
                  controller: _funds,
                  enabled: !_saving,
                  minLines: 2,
                  maxLines: 5,
                  onChanged: (_) => setState(() {}),
                  decoration: const InputDecoration(
                    labelText: 'Where the client’s funds come from',
                    hintText: 'For example: salary, payslips from DBS seen',
                    alignLabelWithHint: true,
                  ),
                ),
                const SizedBox(height: 16),
                Card(
                  margin: EdgeInsets.zero,
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        KiviloSectionHeading(
                          title: _isUcp
                              ? 'Form U6: Enhanced due diligence'
                              : 'Form C: Enhanced due diligence',
                          subtitle:
                              'Record source of funds, source of wealth, supporting documents, and your recommendation.',
                        ),
                        const SizedBox(height: 14),
                        Text('Transaction purpose', style: text.titleSmall),
                        const SizedBox(height: 8),
                        KiviloSegmentedControl<String>(
                          value: _transactionPurpose,
                          allowEmptySelection: true,
                          options: const [
                            KiviloSegmentOption(
                              value: 'OWN_STAY',
                              label: 'Own stay',
                            ),
                            KiviloSegmentOption(
                              value: 'INVESTMENT',
                              label: 'Investment',
                            ),
                            KiviloSegmentOption(
                              value: 'OTHERS',
                              label: 'Others',
                            ),
                          ],
                          onChanged: _saving
                              ? null
                              : (v) => setState(() => _transactionPurpose = v),
                        ),
                        if (_transactionPurpose == 'OTHERS') ...[
                          const SizedBox(height: 10),
                          TextField(
                            controller: _transactionPurposeOther,
                            enabled: !_saving,
                            decoration: const InputDecoration(
                              labelText: 'Specify transaction purpose',
                            ),
                          ),
                        ],
                        const SizedBox(height: 16),
                        _chipGroup(
                          title: 'Source of funds categories',
                          options: ecddSourceOfFundsOptions,
                          selected: _sofCategories,
                        ),
                        if (_sofCategories.contains('Loan / Financing')) ...[
                          const SizedBox(height: 10),
                          TextField(
                            controller: _sofLoanInstitution,
                            enabled: !_saving,
                            decoration: const InputDecoration(
                              labelText: 'Loan or financing institution',
                            ),
                          ),
                        ],
                        if (_sofCategories.contains('Others')) ...[
                          const SizedBox(height: 10),
                          TextField(
                            controller: _sofOther,
                            enabled: !_saving,
                            decoration: const InputDecoration(
                              labelText: 'Specify other source of funds',
                            ),
                          ),
                        ],
                        const SizedBox(height: 16),
                        _chipGroup(
                          title: 'Source of funds supporting documents',
                          options: ecddSourceOfFundsDocs,
                          selected: _sofDocuments,
                        ),
                        const SizedBox(height: 16),
                        _chipGroup(
                          title: 'Source of wealth categories',
                          options: ecddSourceOfWealthOptions,
                          selected: _sowCategories,
                        ),
                        const SizedBox(height: 12),
                        TextField(
                          controller: _estimatedNetWorth,
                          enabled: !_saving,
                          keyboardType: const TextInputType.numberWithOptions(
                            decimal: true,
                          ),
                          decoration: const InputDecoration(
                            labelText: 'Estimated net worth (S\$)',
                            hintText: 'For example: 1,200,000',
                          ),
                        ),
                        const SizedBox(height: 16),
                        _chipGroup(
                          title: 'Source of wealth supporting documents',
                          options: ecddSourceOfWealthDocs,
                          selected: _sowDocuments,
                        ),
                        const SizedBox(height: 14),
                        TextField(
                          controller: _highRiskBasis,
                          enabled: !_saving,
                          minLines: 2,
                          maxLines: 4,
                          decoration: const InputDecoration(
                            labelText: 'Basis for higher-risk rating',
                            hintText:
                                'Explain the risk factors identified for this client or deal',
                            alignLabelWithHint: true,
                          ),
                        ),
                        const SizedBox(height: 16),
                        Text('RES recommendation', style: text.titleSmall),
                        const SizedBox(height: 8),
                        KiviloSegmentedControl<String>(
                          value: _resRecommendation,
                          allowEmptySelection: true,
                          options: const [
                            KiviloSegmentOption(
                              value: 'RECOMMENDED',
                              label: 'Recommended to proceed',
                            ),
                            KiviloSegmentOption(
                              value: 'NOT_RECOMMENDED',
                              label: 'Not recommended to proceed',
                            ),
                          ],
                          onChanged: _saving
                              ? null
                              : (v) => setState(() => _resRecommendation = v),
                        ),
                        const SizedBox(height: 12),
                        TextField(
                          controller: _resRecommendationReason,
                          enabled: !_saving,
                          minLines: 2,
                          maxLines: 4,
                          decoration: const InputDecoration(
                            labelText: 'Reasons for recommendation',
                            hintText:
                                'State why you recommend or do not recommend proceeding',
                            alignLabelWithHint: true,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ],

              // Section 4: Form D Ongoing Due Diligence (shown for renewals)
              if (_isRenewal) ...[
                const SizedBox(height: 16),
                Card(
                  margin: EdgeInsets.zero,
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        const KiviloSectionHeading(
                          title: 'Form D: Ongoing due diligence',
                          subtitle:
                              'Review whether existing client documents and deal activity remain consistent on renewal.',
                        ),
                        const SizedBox(height: 14),
                        TextField(
                          controller: _natureOfRelationship,
                          enabled: !_saving,
                          decoration: const InputDecoration(
                            labelText: 'Nature of relationship',
                            hintText: 'For example: residential lease renewal',
                          ),
                        ),
                        const SizedBox(height: 14),
                        Text('Documents still current', style: text.titleSmall),
                        const SizedBox(height: 8),
                        KiviloSegmentedControl<bool>(
                          value: _informationStillCurrent,
                          allowEmptySelection: true,
                          options: const [
                            KiviloSegmentOption(value: true, label: 'Yes'),
                            KiviloSegmentOption(value: false, label: 'No'),
                          ],
                          onChanged: _saving
                              ? null
                              : (v) =>
                                    setState(() => _informationStillCurrent = v),
                        ),
                        const SizedBox(height: 14),
                        Text('Transactions consistent', style: text.titleSmall),
                        const SizedBox(height: 8),
                        KiviloSegmentedControl<bool>(
                          value: _transactionsConsistent,
                          allowEmptySelection: true,
                          options: const [
                            KiviloSegmentOption(value: true, label: 'Yes'),
                            KiviloSegmentOption(value: false, label: 'No'),
                          ],
                          onChanged: _saving
                              ? null
                              : (v) =>
                                    setState(() => _transactionsConsistent = v),
                        ),
                        const SizedBox(height: 14),
                        Text('RES follow-up', style: text.titleSmall),
                        const SizedBox(height: 8),
                        KiviloSegmentedControl<String>(
                          value: _resFollowUpAction,
                          allowEmptySelection: true,
                          options: const [
                            KiviloSegmentOption(
                              value: 'NO_CHANGES',
                              label: 'No changes',
                            ),
                            KiviloSegmentOption(
                              value: 'UPDATES_REQUIRED',
                              label: 'Updates required',
                            ),
                          ],
                          onChanged: _saving
                              ? null
                              : (v) => setState(() => _resFollowUpAction = v),
                        ),
                        if (_resFollowUpAction == 'UPDATES_REQUIRED') ...[
                          const SizedBox(height: 12),
                          TextField(
                            controller: _resFollowUpDetails,
                            enabled: !_saving,
                            minLines: 2,
                            maxLines: 4,
                            decoration: const InputDecoration(
                              labelText: 'Follow-up details',
                              hintText:
                                  'Describe the updates or documents required',
                              alignLabelWithHint: true,
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                ),
              ],

              if (_error != null) ...[
                const SizedBox(height: 12),
                KiviloNotice(tone: KiviloTone.error, child: Text(_error!)),
              ],
              const SizedBox(height: 20),
              FilledButton(
                onPressed: _saving || !_answered || (_higher && !_hasFunds)
                    ? null
                    : _save,
                child: Text(_saving ? 'Saving…' : 'Save assessment'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// The finished record: what was checked, against what, and the fingerprint that proves
/// it has not changed since.
class CddCompletedScreen extends StatefulWidget {
  const CddCompletedScreen({super.key, required this.item, this.api, this.pdf, this.documentFile});

  final CddCase item;
  final Api? api;
  final ReportPdfFile? pdf;
  final DocumentFile? documentFile;

  @override
  State<CddCompletedScreen> createState() => _CddCompletedScreenState();
}

class _CddCompletedScreenState extends State<CddCompletedScreen> {
  late final _api = widget.api ?? Api();
  bool _downloading = false;

  CddCase get item => widget.item;

  /// The receipt for CEA, drawn on the server from the locked record.
  Future<void> _download() async {
    setState(() => _downloading = true);
    try {
      final url = await _api.cddRecord(item.id);
      if (widget.pdf != null) {
        final file = await widget.pdf!.download(url, 'Kivilo due diligence ${item.reference}');
        final result = await OpenFilex.open(file.path, type: 'application/pdf', uti: 'com.adobe.pdf');
        if (result.type != ResultType.done) {
          throw ApiFailure(
            result.type == ResultType.noAppToOpen
                ? t.pdfNoViewer
                : t.pdfOpenFailed,
            null,
          );
        }
      } else {
        if (!mounted) return;
        await (widget.documentFile ?? DocumentFile()).open(
          context,
          url: url,
          fileName: 'Kivilo due diligence ${item.reference}',
          mimeType: 'application/pdf',
        );
      }
    } catch (error) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(plainError(error))));
    } finally {
      if (mounted) setState(() => _downloading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final p = item.particulars;
    final ruledOut = item.ruledOut.length;
    final latestLists = item.latestLists;
    final hash = item.contentHash;
    return Scaffold(
      appBar: AppBar(),
      body: KiviloContent(
        maxWidth: 560,
        child: ListView(
          padding: kiviloScreenPadding,
          children: [
            const SizedBox(height: 8),
            Center(
              child: SizedBox(
                width: 96,
                height: 72,
                child: Stack(
                  children: [
                    Container(
                      width: 64,
                      height: 64,
                      decoration: BoxDecoration(color: kivilo.ctaBg, borderRadius: BorderRadius.circular(18)),
                      child: Icon(Icons.fact_check_outlined, color: kivilo.ctaFg, size: 32),
                    ),
                    Positioned(
                      right: 0,
                      bottom: 0,
                      child: Container(
                        width: 44,
                        height: 44,
                        decoration: BoxDecoration(
                          color: kivilo.green,
                          shape: BoxShape.circle,
                          border: Border.all(color: kivilo.canvas, width: 3),
                        ),
                        child: Icon(Icons.check_rounded, color: kivilo.ctaFg, size: 24),
                      ),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 20),
            Text('Client verified', textAlign: TextAlign.center, style: text.headlineMedium),
            const SizedBox(height: 6),
            Text('${item.clientName}: due diligence complete', textAlign: TextAlign.center, style: text.bodyLarge),
            const SizedBox(height: 24),
            _Facts(rows: [
              ('Client', '${item.clientName}, ${_role(item.clientRole).toLowerCase()}'),
              if (p != null) (_cddIdTypeLabel(p.idType), '${p.idNumber}, original seen'),
              ('Screening', _screeningOutcomeLabel(item, ruledOut, compact: true)),
              if (latestLists.isNotEmpty) ('Lists', latestLists.join(', ')),
              ('Risk', item.riskLevel == 'HIGHER' ? 'Higher, source of funds recorded' : 'Standard'),
              if (item.riskLevel == 'HIGHER' && item.approvedAt != null) ...[
                if (item.approvedBy != null && item.approvedBy!.trim().isNotEmpty)
                  ('Approved by', item.approvedBy!.trim()),
                ('Approved on', _dateTime(item.approvedAt!)),
              ],
              if (item.completedAt case final at?) ('Completed', _dateTime(at)),
              ('Reference', item.reference),
              if (hash != null) ('Fingerprint', '${hash.substring(0, 8)}…${hash.substring(hash.length - 4)}'),
            ]),
            const SizedBox(height: 12),
            Text(
              'This record is locked. Kivilo keeps it for five years, as CEA requires.',
              textAlign: TextAlign.center,
              style: text.bodySmall,
            ),
            const SizedBox(height: 24),
            FilledButton.icon(
              onPressed: _downloading ? null : _download,
              icon: const Icon(Icons.description_outlined, size: 20),
              label: Text(_downloading ? 'Preparing the record…' : 'Download record for CEA'),
            ),
            const SizedBox(height: kiviloButtonGap),
            OutlinedButton(onPressed: () => Navigator.of(context).pop(), child: const Text('Done')),
          ],
        ),
      ),
    );
  }
}

/// Every nationality the server accepts, searchable, with the common ones first.
class _CountryPicker extends StatefulWidget {
  const _CountryPicker({this.selected});

  final String? selected;

  @override
  State<_CountryPicker> createState() => _CountryPickerState();
}

class _CountryPickerState extends State<_CountryPicker> {
  String _query = '';

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final query = _query.trim().toLowerCase();
    final found = [for (final country in countries) if (country.toLowerCase().contains(query)) country];
    Widget row(String country) => ListTile(
      title: Text(country),
      trailing: country == widget.selected ? Icon(Icons.check_rounded, color: context.kivilo.accent) : null,
      onTap: () => Navigator.of(context).pop(country),
    );
    return Scaffold(
      appBar: AppBar(title: const Text('Nationality')),
      body: KiviloContent(
        maxWidth: 720,
        child: ListView(
          padding: const EdgeInsets.only(bottom: 24),
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
              child: TextField(
                autofocus: true,
                onChanged: (value) => setState(() => _query = value),
                decoration: const InputDecoration(hintText: 'Search countries'),
              ),
            ),
            if (query.isEmpty) ...[
              Padding(padding: const EdgeInsets.fromLTRB(16, 12, 16, 4), child: KiviloEyebrow('Common')),
              for (final country in commonCountries) row(country),
              Padding(padding: const EdgeInsets.fromLTRB(16, 16, 16, 4), child: KiviloEyebrow('All countries')),
            ],
            for (final country in found) row(country),
            if (found.isEmpty)
              Padding(
                padding: const EdgeInsets.all(24),
                child: Text('No country matches “$_query”.', textAlign: TextAlign.center, style: text.bodyMedium),
              ),
          ],
        ),
      ),
    );
  }
}

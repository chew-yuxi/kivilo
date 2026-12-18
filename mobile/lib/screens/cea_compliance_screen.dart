import 'dart:async';

import 'package:file_selector/file_selector.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:image_picker/image_picker.dart';
import 'package:share_plus/share_plus.dart';

import '../models/cea.dart';
import '../services/api.dart';
import '../services/capture_queue.dart';
import '../services/document_file.dart';
import '../services/external_url.dart';
import '../services/whatsapp_share.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_layout.dart';
import '../ui/kivilo_skeleton.dart';
import '../ui/kivilo_theme.dart';
import 'cdd_screen.dart';
import 'signature_screen.dart';

// Shared formatting and styling helpers

const _tabularStyle = TextStyle(
  fontFeatures: [FontFeature.tabularFigures()],
);

String _ceaStatusLabel(String status) => switch (status) {
  'NOT_STARTED' => 'Not started',
  'DRAFT' => 'Draft',
  'AWAITING_SIGNATURE' => 'Awaiting signature',
  'COMPLETED' || 'COMPLETE' => 'Completed',
  'VOIDED' => 'Voided',
  'WAITING_FOR_CLIENT' => 'Waiting for client',
  'NEEDS_REVIEW' => 'Needs your review',
  'ESCALATED' => 'Escalated',
  _ => status,
};

(Color fill, Color ink) _ceaStatusColors(KiviloPalette kivilo, String status) =>
    switch (status) {
      'COMPLETED' || 'COMPLETE' => (kivilo.greenSoft, kivilo.green),
      'AWAITING_SIGNATURE' || 'NEEDS_REVIEW' => (kivilo.roseBlush, kivilo.accent),
      'ESCALATED' => (kivilo.redSoft, kivilo.red),
      'VOIDED' => (kivilo.surfaceRaised, kivilo.inkSubtle),
      'DRAFT' => (kivilo.amberSoft, kivilo.amber),
      _ => (kivilo.surfaceRaised, kivilo.inkSecondary),
    };

String _displayIsoRange(String startIso, String endIso) {
  final start = parseCeaIsoDate(startIso);
  final end = parseCeaIsoDate(endIso);
  if (start != null && end != null) {
    return '${formatCeaDisplayDate(start)} to ${formatCeaDisplayDate(end)}';
  }
  if (start != null) return formatCeaDisplayDate(start);
  if (end != null) return formatCeaDisplayDate(end);
  return '';
}

String _inferLeasePeriodLabel(String startIso, String endIso) {
  final start = parseCeaIsoDate(startIso);
  final end = parseCeaIsoDate(endIso);
  if (start == null || end == null || !end.isAfter(start)) return '12 months';
  final days = end.difference(start).inDays + 1;
  final months = (days / 30.4375).round();
  if (months <= 0) return '12 months';
  if (months == 1) return '1 month';
  return '$months months';
}

String _formatBytes(int bytes) {
  if (bytes < 1024) return '$bytes B';
  if (bytes < 1024 * 1024) return '${(bytes / 1024).toStringAsFixed(0)} KB';
  return '${(bytes / (1024 * 1024)).toStringAsFixed(1)} MB';
}

/// Sniffs real magic bytes for CEA verification proofs so mismatched iOS/Android
/// photo library extensions never fail backend magic-byte verification.
String? sniffCeaEvidenceMime(Uint8List bytes) {
  bool starts(List<int> sig, [int offset = 0]) {
    if (bytes.length < offset + sig.length) return false;
    for (var i = 0; i < sig.length; i++) {
      if (bytes[offset + i] != sig[i]) return false;
    }
    return true;
  }

  if (starts(const [0x25, 0x50, 0x44, 0x46, 0x2D])) return 'application/pdf';
  if (starts(const [0xFF, 0xD8, 0xFF])) return 'image/jpeg';
  if (starts(const [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])) {
    return 'image/png';
  }
  if (starts(const [0x52, 0x49, 0x46, 0x46]) &&
      starts(const [0x57, 0x45, 0x42, 0x50], 8)) {
    return 'image/webp';
  }
  return null;
}

/// Aligns the uploaded filename extension to the real sniffed MIME type.
String normalizeCeaEvidenceFileName(String rawName, String mimeType) {
  final expectedExt = switch (mimeType) {
    'application/pdf' => '.pdf',
    'image/png' => '.png',
    'image/webp' => '.webp',
    _ => '.jpg',
  };
  final trimmed = rawName.trim();
  if (trimmed.isEmpty) return 'verification-proof$expectedExt';
  final lower = trimmed.toLowerCase();
  if (mimeType == 'image/jpeg' &&
      (lower.endsWith('.jpg') || lower.endsWith('.jpeg'))) {
    return trimmed;
  }
  if (lower.endsWith(expectedExt)) return trimmed;
  final dot = trimmed.lastIndexOf('.');
  final base = dot > 0 ? trimmed.substring(0, dot) : trimmed;
  return '$base$expectedExt';
}

final _validMoneyGroupingRe = RegExp(
  r'^(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?$',
);

/// Strips leading SGD/S$/$ prefix and valid thousands-grouped commas from numeric
/// amount inputs. Malformed commas (such as `1,50`) are preserved so validation
/// rejects them instead of silently changing the value.
String stripSgdCurrencyPrefix(String raw) {
  final withoutPrefix = raw
      .trim()
      .replaceFirst(RegExp(r'^(?:S\$|SGD|\$)\s*', caseSensitive: false), '')
      .trim();
  if (!_validMoneyGroupingRe.hasMatch(withoutPrefix)) {
    return withoutPrefix;
  }
  return withoutPrefix.replaceAll(',', '');
}

/// Converts a positive SGD amount (including cents) into official English words
/// for Form 7 Clause 5 expected rental.
String sgdAmountToWords(String raw) {
  final cleaned = stripSgdCurrencyPrefix(raw);
  if (cleaned.isEmpty || !RegExp(r'^\d{1,6}(\.\d{1,2})?$').hasMatch(cleaned)) {
    return '';
  }
  final parsed = double.tryParse(cleaned);
  if (parsed == null || parsed <= 0 || parsed >= 1000000) return '';
  final totalCents = (parsed * 100).round();
  final whole = totalCents ~/ 100;
  final cents = totalCents % 100;
  const ones = [
    '',
    'One',
    'Two',
    'Three',
    'Four',
    'Five',
    'Six',
    'Seven',
    'Eight',
    'Nine',
    'Ten',
    'Eleven',
    'Twelve',
    'Thirteen',
    'Fourteen',
    'Fifteen',
    'Sixteen',
    'Seventeen',
    'Eighteen',
    'Nineteen',
  ];
  const tens = [
    '',
    '',
    'Twenty',
    'Thirty',
    'Forty',
    'Fifty',
    'Sixty',
    'Seventy',
    'Eighty',
    'Ninety',
  ];
  String chunkToWords(int n) {
    final out = <String>[];
    var rem = n;
    if (rem >= 100) {
      out.add('${ones[rem ~/ 100]} Hundred');
      rem %= 100;
    }
    if (rem >= 20) {
      out.add(tens[rem ~/ 10]);
      if (rem % 10 > 0) out.add(ones[rem % 10]);
    } else if (rem > 0) {
      out.add(ones[rem]);
    }
    return out.join(' ');
  }

  final wholeParts = <String>[];
  final thousands = whole ~/ 1000;
  final remainder = whole % 1000;
  if (thousands > 0) wholeParts.add('${chunkToWords(thousands)} Thousand');
  if (remainder > 0) wholeParts.add(chunkToWords(remainder));
  final wholeWords = wholeParts.join(' ');
  if (cents == 0) {
    return wholeWords.isEmpty ? '' : '$wholeWords Only';
  }
  final centsWords = chunkToWords(cents);
  if (wholeWords.isEmpty) {
    return 'Cents $centsWords Only';
  }
  return '$wholeWords and Cents $centsWords Only';
}

String _defaultCeaInitials(String name) {
  final parts = name
      .trim()
      .split(RegExp(r'\s+'))
      .where((p) => p.isNotEmpty)
      .toList();
  if (parts.isEmpty) return 'NA';
  if (parts.length == 1) {
    final first = parts.first;
    return first.substring(0, first.length < 2 ? first.length : 2).toUpperCase();
  }
  return parts.take(4).map((p) => p[0]).join().toUpperCase();
}

String _singaporeTodayIso() {
  final sgt = DateTime.now().toUtc().add(const Duration(hours: 8));
  return formatCeaIsoDate(DateTime.utc(sgt.year, sgt.month, sgt.day));
}

String _verificationPortalLabel(String? portal) => switch (portal) {
  'ICA_NRIC' => 'ICA (NRIC)',
  'ICA_PHYSICAL_LTP' => 'ICA (Physical LTP)',
  'FILESG_DIGITAL_LTP' => 'FileSG (Digital LTP)',
  'MOM_SGWORKPASS' => 'MOM SGWorkPass',
  _ => '',
};

ButtonStyle _tonalButtonStyle(BuildContext context, {bool onCard = true}) {
  final kivilo = context.kivilo;
  return FilledButton.styleFrom(
    backgroundColor: onCard ? kivilo.surfaceRaised : kivilo.surface,
    foregroundColor: kivilo.ink,
    elevation: 0,
    shape: const StadiumBorder(),
    minimumSize: const Size(0, 44),
  );
}

const _annexADeclarationText =
    'We declare that we have conducted the due diligence checks on the NRIC/pass/permit as stated above and we have kept the necessary records arising from the checks.';

const _annexAAcknowledgementBaseText =
    'I acknowledge that the NRIC/pass/permit checks as stated have been carried out on the tenant(s) and occupier(s).';

const _annexAAcknowledgementHdbSentence =
    'Where the property involved is a HDB flat, the landlord must comply with HDB\'s terms and conditions of renting out the flat, including the need to conduct regular checks and ensure that the tenants do not misuse the flat, further rent out the flat, and/or create nuisance to their neighbours.';

class _CeaPill extends StatelessWidget {
  const _CeaPill({required this.label, required this.fill, required this.ink});

  final String label;
  final Color fill;
  final Color ink;

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
    decoration: BoxDecoration(
      color: fill,
      borderRadius: BorderRadius.circular(999),
    ),
    child: Text(
      label,
      style: Theme.of(context).textTheme.labelMedium?.copyWith(
        color: ink,
        fontWeight: FontWeight.w600,
        fontFeatures: const [FontFeature.tabularFigures()],
      ),
    ),
  );
}

class _TonalCard extends StatelessWidget {
  const _TonalCard({
    required this.child,
    this.padding = const EdgeInsets.all(16),
    this.color,
  });

  final Widget child;
  final EdgeInsetsGeometry padding;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    return Material(
      color: color ?? kivilo.surface,
      borderRadius: BorderRadius.circular(18),
      clipBehavior: Clip.antiAlias,
      child: Padding(padding: padding, child: child),
    );
  }
}

class _BorderlessFooter extends StatelessWidget {
  const _BorderlessFooter({required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    return DecoratedBox(
      decoration: BoxDecoration(
        color: kivilo.canvas,
        border: Border(top: BorderSide(color: kivilo.hairline, width: 1)),
      ),
      child: KiviloActionFooter(child: child),
    );
  }
}

// 1. CeaComplianceScreen (Hub for Packs 1, 2, and 3)

class CeaComplianceScreen extends StatefulWidget {
  const CeaComplianceScreen({
    super.key,
    required this.tenancyId,
    this.api,
    this.documentFile,
    this.pickEvidenceFile,
    this.pickEvidencePhoto,
    this.onOpenUrl,
  });

  final String tenancyId;
  final Api? api;
  final DocumentFile? documentFile;
  final Future<XFile?> Function()? pickEvidenceFile;
  final Future<XFile?> Function()? pickEvidencePhoto;
  final Future<void> Function(Uri uri)? onOpenUrl;

  @override
  State<CeaComplianceScreen> createState() => _CeaComplianceScreenState();
}

class _CeaComplianceScreenState extends State<CeaComplianceScreen> {
  late final _api = widget.api ?? Api();
  late final _docs = widget.documentFile ?? DocumentFile();
  late Future<TenancyCeaPack> _future = _api.tenancyCeaPack(widget.tenancyId);
  bool _busy = false;

  Future<void> _refresh() async {
    final next = _api.tenancyCeaPack(widget.tenancyId);
    setState(() => _future = next);
    await next;
  }

  Future<void> _openAgreementEditor(
    TenancyCeaPack pack, {
    CeaAgencyAgreement? existing,
  }) async {
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => CeaAgreementEditorScreen(
          tenancyId: pack.tenancyId,
          defaults: pack.defaults,
          existing: existing,
          api: _api,
          documentFile: _docs,
        ),
      ),
    );
    if (mounted) await _refresh();
  }

  Future<void> _openChecklist(TenancyCeaPack pack) async {
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => CeaChecklistScreen(
          tenancyId: pack.tenancyId,
          defaults: pack.defaults,
          isHdb: pack.isHdb,
          initialChecklist: pack.checklist,
          api: _api,
          documentFile: _docs,
          pickEvidenceFile: widget.pickEvidenceFile,
          pickEvidencePhoto: widget.pickEvidencePhoto,
          onOpenUrl: widget.onOpenUrl,
        ),
      ),
    );
    if (mounted) await _refresh();
  }

  Future<void> _openCddCase(String caseId) async {
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => CddCaseScreen(id: caseId, api: _api),
      ),
    );
    if (mounted) await _refresh();
  }

  Future<void> _startCddForParty(
    TenancyCeaPack pack, {
    required String role,
    required CeaPartyDefault party,
  }) async {
    final relation = await showKiviloDrawer<String>(
      context: context,
      builder: (drawerContext) => _PartyRelationDrawer(
        role: role,
        partyName: party.name,
        partyEmail: party.email,
      ),
    );
    if (relation == null || !mounted) return;
    setState(() => _busy = true);
    try {
      final caseId = await _api.startDeal(
        clientName: party.name,
        clientEmail: party.email,
        clientRole: role,
        partyRelation: relation,
        tenancyId: pack.tenancyId,
      );
      if (!mounted) return;
      await _openCddCase(caseId);
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(plainError(error))));
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _openCddPdf(CeaPackCddItem item, {required bool share}) async {
    setState(() => _busy = true);
    try {
      final url = await _api.cddRecord(item.id);
      final fileName = 'CEA Client Due Diligence ${item.clientName}.pdf';
      if (!mounted) return;
      if (share) {
        final file = await _docs.download(
          url,
          fileName: fileName,
          mimeType: 'application/pdf',
        );
        await SharePlus.instance.share(
          ShareParams(
            files: [XFile(file.path, mimeType: 'application/pdf')],
            text: 'CEA Client Due Diligence record for ${item.clientName}',
          ),
        );
      } else {
        await _docs.open(
          context,
          url: url,
          fileName: fileName,
          mimeType: 'application/pdf',
        );
      }
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(plainError(error))));
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _openAgreementPdf(
    CeaAgencyAgreement agreement, {
    required bool share,
  }) async {
    setState(() => _busy = true);
    try {
      final pdf = await _api.ceaAgreementPdfUrl(agreement.id);
      if (!mounted) return;
      if (share) {
        final file = await _docs.download(
          pdf.url,
          fileName: pdf.filename,
          mimeType: 'application/pdf',
        );
        await SharePlus.instance.share(
          ShareParams(
            files: [XFile(file.path, mimeType: 'application/pdf')],
            text: 'CEA ${agreement.shortTitle} Estate Agency Agreement',
          ),
        );
      } else {
        await _docs.open(
          context,
          url: pdf.url,
          fileName: pdf.filename,
          mimeType: 'application/pdf',
        );
      }
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(plainError(error))));
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    return Scaffold(
      appBar: AppBar(title: const Text('CEA Forms & Compliance')),
      body: KiviloContent(
        maxWidth: 840,
        child: FutureBuilder<TenancyCeaPack>(
          future: _future,
          builder: (context, snapshot) {
            if (snapshot.hasError) {
              return KiviloMessage(
                icon: Icons.error_outline,
                title: 'Could not load CEA forms',
                body: plainError(snapshot.error!),
                actionLabel: 'Try again',
                onAction: _refresh,
              );
            }
            if (!snapshot.hasData) {
              return const Padding(
                padding: kiviloScreenPadding,
                child: KiviloListSkeleton(rows: 3),
              );
            }
            final pack = snapshot.data!;
            if (!pack.applicable) {
              return KiviloMessage(
                icon: Icons.info_outline,
                title: 'Singapore properties only',
                body:
                    'CEA Estate Agency Agreements, Annex A checklists, and client due diligence apply to residential leases in Singapore.',
              );
            }

            final leasePeriod = _displayIsoRange(
              pack.defaults.rentalStartDate,
              pack.defaults.rentalEndDate,
            );
            final activeAgreements = pack.agreements
                .where((a) => a.status != 'VOIDED')
                .toList();
            final readyCount = pack.completedPacksCount;
            final pack1Primary = activeAgreements.isEmpty;
            final pack2Primary =
                !pack1Primary && pack.summary.checklistStatus != 'COMPLETED';

            return RefreshIndicator(
              onRefresh: _refresh,
              child: ListView(
                physics: const AlwaysScrollableScrollPhysics(),
                padding: kiviloScreenPadding,
                children: [
                  _TonalCard(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    pack.defaults.propertyAddress,
                                    style: text.titleLarge,
                                  ),
                                  if (leasePeriod.isNotEmpty) ...[
                                    const SizedBox(height: 4),
                                    Text(
                                      leasePeriod,
                                      style: text.bodySmall?.copyWith(
                                        color: kivilo.inkSecondary,
                                        fontFeatures: const [
                                          FontFeature.tabularFigures(),
                                        ],
                                      ),
                                    ),
                                  ],
                                ],
                              ),
                            ),
                            const SizedBox(width: 8),
                            _CeaPill(
                              label: pack.summary.overallReady
                                  ? 'Ready'
                                  : '$readyCount of 3',
                              fill: pack.summary.overallReady
                                  ? kivilo.greenSoft
                                  : kivilo.roseBlush,
                              ink: pack.summary.overallReady
                                  ? kivilo.green
                                  : kivilo.accent,
                            ),
                          ],
                        ),
                        const SizedBox(height: 14),
                        KiviloProgressBar(
                          value: readyCount / 3,
                          color: pack.summary.overallReady
                              ? kivilo.green
                              : kivilo.accent,
                        ),
                        const SizedBox(height: 12),
                        Text(
                          pack.isHdb
                              ? 'HDB lease: complete the Agency Agreement and Occupier Checklist. AML client checks are exempt for HDB.'
                              : 'Private lease: complete the Agency Agreement, Occupier Checklist, and AML client check before signing.',
                          style: text.bodySmall?.copyWith(
                            color: kivilo.inkSecondary,
                          ),
                        ),
                      ],
                    ),
                  ),

                  // Pack 1: Estate Agency Agreements
                  const SizedBox(height: kiviloSectionGap),
                  const KiviloSectionHeading(
                    title: 'Estate agency agreement',
                    subtitle: 'Prescribed CEA Forms 3, 4, 7 and 8',
                  ),
                  const SizedBox(height: kiviloHeadingGap),
                  if (pack.agreements.isEmpty)
                    _TonalCard(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          Row(
                            children: [
                              Icon(
                                Icons.handshake_outlined,
                                color: kivilo.inkSecondary,
                                size: 22,
                              ),
                              const SizedBox(width: 10),
                              Expanded(
                                child: Text(
                                  'No CEA agreement prepared yet',
                                  style: text.titleSmall,
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 6),
                          Text(
                            'Pre-filled from your tenancy details. Sign in person or send a remote signing link.',
                            style: text.bodySmall?.copyWith(
                              color: kivilo.inkSecondary,
                            ),
                          ),
                          const SizedBox(height: 14),
                          if (pack1Primary)
                            FilledButton.icon(
                              onPressed: _busy
                                  ? null
                                  : () => _openAgreementEditor(pack),
                              icon: const Icon(Icons.add, size: 18),
                              label: const Text('Prepare CEA form'),
                            )
                          else
                            FilledButton.tonalIcon(
                              style: _tonalButtonStyle(context),
                              onPressed: _busy
                                  ? null
                                  : () => _openAgreementEditor(pack),
                              icon: const Icon(Icons.add, size: 18),
                              label: const Text('Prepare CEA form'),
                            ),
                        ],
                      ),
                    )
                  else ...[
                    for (final agreement in pack.agreements) ...[
                      _AgreementSummaryCard(
                        agreement: agreement,
                        busy: _busy,
                        onOpen: () =>
                            _openAgreementEditor(pack, existing: agreement),
                        onViewPdf: () =>
                            _openAgreementPdf(agreement, share: false),
                        onSharePdf: () =>
                            _openAgreementPdf(agreement, share: true),
                      ),
                      const SizedBox(height: 10),
                    ],
                    FilledButton.tonalIcon(
                      style: _tonalButtonStyle(context, onCard: false),
                      onPressed: _busy
                          ? null
                          : () => _openAgreementEditor(pack),
                      icon: const Icon(Icons.add, size: 18),
                      label: const Text('Prepare CEA form'),
                    ),
                  ],

                  // Pack 2: Occupier & Pass Checklist (Annex A)
                  const SizedBox(height: kiviloSectionGap),
                  const KiviloSectionHeading(
                    title: 'Occupier & pass checklist',
                    subtitle: 'CEA Annex A (Women\'s Charter & Immigration Act)',
                  ),
                  const SizedBox(height: kiviloHeadingGap),
                  _Pack2SummaryCard(
                    pack: pack,
                    busy: _busy,
                    isPrimary: pack2Primary,
                    onOpen: () => _openChecklist(pack),
                  ),

                  // Pack 3: Client Due Diligence
                  const SizedBox(height: kiviloSectionGap),
                  const KiviloSectionHeading(
                    title: 'Client due diligence',
                    subtitle: 'Anti-money laundering (AML) client check and risk review',
                  ),
                  const SizedBox(height: kiviloHeadingGap),
                  if (pack.isHdb) ...[
                    KiviloNotice(
                      tone: KiviloTone.info,
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Icon(
                            Icons.info_outline,
                            size: 18,
                            color: kivilo.inkSecondary,
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              'Exempt for HDB residential lease. You can still run an optional check below if needed.',
                              style: text.bodySmall?.copyWith(color: kivilo.ink),
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 12),
                  ],
                  _Pack3PartyCard(
                    role: 'LANDLORD',
                    party: pack.defaults.landlord,
                    existing: pack.cddCases
                        .where((c) => c.clientRole == 'LANDLORD')
                        .firstOrNull,
                    busy: _busy,
                    onStart: () => _startCddForParty(
                      pack,
                      role: 'LANDLORD',
                      party: pack.defaults.landlord,
                    ),
                    onOpen: _openCddCase,
                    onViewPdf: (item) => _openCddPdf(item, share: false),
                    onSharePdf: (item) => _openCddPdf(item, share: true),
                  ),
                  const SizedBox(height: 10),
                  _Pack3PartyCard(
                    role: 'TENANT',
                    party: pack.defaults.tenant,
                    existing: pack.cddCases
                        .where((c) => c.clientRole == 'TENANT')
                        .firstOrNull,
                    busy: _busy,
                    onStart: () => _startCddForParty(
                      pack,
                      role: 'TENANT',
                      party: pack.defaults.tenant,
                    ),
                    onOpen: _openCddCase,
                    onViewPdf: (item) => _openCddPdf(item, share: false),
                    onSharePdf: (item) => _openCddPdf(item, share: true),
                  ),
                ],
              ),
            );
          },
        ),
      ),
    );
  }
}

class _AgreementSummaryCard extends StatelessWidget {
  const _AgreementSummaryCard({
    required this.agreement,
    required this.busy,
    required this.onOpen,
    required this.onViewPdf,
    required this.onSharePdf,
  });

  final CeaAgencyAgreement agreement;
  final bool busy;
  final VoidCallback onOpen;
  final VoidCallback onViewPdf;
  final VoidCallback onSharePdf;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final (fill, ink) = _ceaStatusColors(kivilo, agreement.status);
    final roleLabel = agreement.clientRole == 'LANDLORD'
        ? 'Landlord'
        : 'Tenant';
    final scopeLabel = agreement.exclusive ? 'Exclusive' : 'Non-Exclusive';
    final signedClients = agreement.clientSignatures.length;
    final totalClients = agreement.payload.clients.length;

    return Material(
      color: kivilo.surface,
      borderRadius: BorderRadius.circular(18),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: busy ? null : onOpen,
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Wrap(
                spacing: 8,
                runSpacing: 6,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  _CeaPill(
                    label: _ceaStatusLabel(agreement.status),
                    fill: fill,
                    ink: ink,
                  ),
                  Text(
                    agreement.shortTitle,
                    style: text.labelMedium?.copyWith(
                      color: kivilo.inkSubtle,
                      fontFeatures: const [FontFeature.tabularFigures()],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              Text(
                '$scopeLabel $roleLabel agreement',
                style: text.titleMedium,
              ),
              const SizedBox(height: 4),
              Text(
                agreement.payload.clients.isEmpty
                    ? 'Agreement date: ${formatCeaIsoDisplayDate(agreement.agreementDate)}'
                    : '${agreement.payload.clients.first.name}, $signedClients/$totalClients signed',
                style: text.bodySmall?.copyWith(
                  color: kivilo.inkSecondary,
                  fontFeatures: const [FontFeature.tabularFigures()],
                ),
              ),
              const SizedBox(height: 12),
              KiviloButtonRow(
                spacing: 8,
                children: [
                  FilledButton.tonalIcon(
                    style: _tonalButtonStyle(context),
                    onPressed: busy ? null : onViewPdf,
                    icon: const Icon(Icons.description_outlined, size: 16),
                    label: const Text(
                      'View PDF',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                  FilledButton.tonalIcon(
                    style: _tonalButtonStyle(context),
                    onPressed: busy ? null : onSharePdf,
                    icon: const Icon(Icons.share_outlined, size: 16),
                    label: const Text(
                      'Share PDF',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _Pack2SummaryCard extends StatelessWidget {
  const _Pack2SummaryCard({
    required this.pack,
    required this.busy,
    required this.isPrimary,
    required this.onOpen,
  });

  final TenancyCeaPack pack;
  final bool busy;
  final bool isPrimary;
  final VoidCallback onOpen;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final status = pack.summary.checklistStatus;
    final (fill, ink) = _ceaStatusColors(kivilo, status);
    final occupiers = pack.summary.checklistOccupierCount;
    final evidence = pack.summary.checklistEvidenceCount;

    return Material(
      color: kivilo.surface,
      borderRadius: BorderRadius.circular(18),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: busy ? null : onOpen,
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  Icon(
                    status == 'COMPLETED'
                        ? Icons.check_circle_rounded
                        : Icons.fact_check_outlined,
                    color: status == 'COMPLETED'
                        ? kivilo.green
                        : kivilo.inkSecondary,
                    size: 20,
                  ),
                  const SizedBox(width: 8),
                  _CeaPill(
                    label: _ceaStatusLabel(status),
                    fill: fill,
                    ink: ink,
                  ),
                ],
              ),
              const SizedBox(height: 10),
              Text(
                'Annex A due diligence',
                style: text.titleMedium,
              ),
              const SizedBox(height: 3),
              Text(
                '$occupiers ${occupiers == 1 ? 'occupier' : 'occupiers'}, $evidence ${evidence == 1 ? 'proof' : 'proofs'} uploaded',
                style: text.bodySmall?.copyWith(
                  color: kivilo.inkSecondary,
                  fontFeatures: const [FontFeature.tabularFigures()],
                ),
              ),
              const SizedBox(height: 14),
              if (isPrimary)
                FilledButton(
                  onPressed: busy ? null : onOpen,
                  child: Text(
                    status == 'NOT_STARTED'
                        ? 'Start occupier checklist'
                        : 'Continue checklist',
                  ),
                )
              else
                FilledButton.tonal(
                  style: _tonalButtonStyle(context),
                  onPressed: busy ? null : onOpen,
                  child: Text(
                    status == 'COMPLETED'
                        ? 'View completed checklist'
                        : status == 'NOT_STARTED'
                        ? 'Start occupier checklist'
                        : 'Open occupier checklist',
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

class _Pack3PartyCard extends StatelessWidget {
  const _Pack3PartyCard({
    required this.role,
    required this.party,
    required this.existing,
    required this.busy,
    required this.onStart,
    required this.onOpen,
    required this.onViewPdf,
    required this.onSharePdf,
  });

  final String role;
  final CeaPartyDefault party;
  final CeaPackCddItem? existing;
  final bool busy;
  final VoidCallback onStart;
  final ValueChanged<String> onOpen;
  final ValueChanged<CeaPackCddItem> onViewPdf;
  final ValueChanged<CeaPackCddItem> onSharePdf;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final roleLabel = role == 'LANDLORD' ? 'Landlord' : 'Tenant';
    final status = existing?.status ?? 'NOT_STARTED';
    final (fill, ink) = _ceaStatusColors(kivilo, status);
    final relationLabel = existing?.partyRelation == 'UNREPRESENTED_COUNTERPARTY'
        ? 'Unrepresented counterparty'
        : 'Client';

    return Material(
      color: kivilo.surface,
      borderRadius: BorderRadius.circular(18),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: busy
            ? null
            : () => existing == null ? onStart() : onOpen(existing!.id),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Wrap(
                spacing: 8,
                runSpacing: 6,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  Icon(
                    existing?.isComplete == true
                        ? Icons.verified_outlined
                        : Icons.person_outline,
                    color: existing?.isComplete == true
                        ? kivilo.green
                        : kivilo.inkSecondary,
                    size: 20,
                  ),
                  _CeaPill(
                    label: _ceaStatusLabel(status),
                    fill: fill,
                    ink: ink,
                  ),
                  if (existing != null &&
                      existing!.riskLevel == 'HIGHER' &&
                      existing!.approvedAt != null)
                    _CeaPill(
                      label: 'Approved',
                      fill: kivilo.greenSoft,
                      ink: kivilo.green,
                    ),
                ],
              ),
              const SizedBox(height: 10),
              Text('$roleLabel: ${party.name}', style: text.titleSmall),
              const SizedBox(height: 3),
              Text(
                existing == null
                    ? 'Not started yet. Tap to choose Client or Unrepresented counterparty.'
                    : '$relationLabel${existing!.riskLevel != null ? ', ${existing!.riskLevel == 'HIGHER' ? 'Higher risk' : 'Standard risk'}' : ''}',
                style: text.bodySmall?.copyWith(
                  color: kivilo.inkSecondary,
                ),
              ),
              if (existing != null && existing!.isComplete) ...[
                const SizedBox(height: 12),
                KiviloButtonRow(
                  spacing: 8,
                  children: [
                    FilledButton.tonalIcon(
                      style: _tonalButtonStyle(context),
                      onPressed: busy ? null : () => onViewPdf(existing!),
                      icon: const Icon(Icons.description_outlined, size: 16),
                      label: const Text(
                        'View PDF',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                    FilledButton.tonalIcon(
                      style: _tonalButtonStyle(context),
                      onPressed: busy ? null : () => onSharePdf(existing!),
                      icon: const Icon(Icons.share_outlined, size: 16),
                      label: const Text(
                        'Share PDF',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                  ],
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

class _PartyRelationDrawer extends StatefulWidget {
  const _PartyRelationDrawer({
    required this.role,
    required this.partyName,
    this.partyEmail,
  });

  final String role;
  final String partyName;
  final String? partyEmail;

  @override
  State<_PartyRelationDrawer> createState() => _PartyRelationDrawerState();
}

class _PartyRelationDrawerState extends State<_PartyRelationDrawer> {
  String _relation = 'CLIENT';

  @override
  Widget build(BuildContext context) {
    final roleLabel = widget.role == 'LANDLORD' ? 'Landlord' : 'Tenant';
    return KiviloDrawer(
      title: Text('Check $roleLabel'),
      content: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            'Select how you act for ${widget.partyName} in this lease.',
            style: Theme.of(context).textTheme.bodyMedium,
          ),
          const SizedBox(height: 14),
          KiviloSegmentedControl<String>(
            value: _relation,
            options: const [
              KiviloSegmentOption(value: 'CLIENT', label: 'Client'),
              KiviloSegmentOption(
                value: 'UNREPRESENTED_COUNTERPARTY',
                label: 'Unrepresented',
              ),
            ],
            onChanged: (value) {
              if (value != null) setState(() => _relation = value);
            },
          ),
          const SizedBox(height: 10),
          Text(
            _relation == 'CLIENT'
                ? 'Use Client when you represent this party directly (CEA Forms A1/A2).'
                : 'Use Unrepresented counterparty when this party has no agent (CEA Forms U1/U2).',
            style: Theme.of(
              context,
            ).textTheme.bodySmall?.copyWith(color: context.kivilo.inkSecondary),
          ),
        ],
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: const Text('Cancel'),
        ),
        FilledButton(
          onPressed: () => Navigator.of(context).pop(_relation),
          child: const Text('Start check'),
        ),
      ],
    );
  }
}

// 2. CeaAgreementEditorScreen (Pack 1: Prescribed Forms 3, 4, 7, 8)

class _ClientDraft {
  _ClientDraft({
    required this.slot,
    String name = '',
    this.originalName,
    String idNumber = '',
    this.existingIdMasked,
    String address = '',
    String email = '',
    this.hasInterpreter = false,
    String interpreterName = '',
    String interpreterIdNumber = '',
    this.existingInterpreterIdMasked,
  }) : name = TextEditingController(text: name),
       idNumber = TextEditingController(text: idNumber),
       address = TextEditingController(text: address),
       email = TextEditingController(text: email),
       interpreterName = TextEditingController(text: interpreterName),
       interpreterIdNumber = TextEditingController(text: interpreterIdNumber);

  final int slot;
  final TextEditingController name;
  String? originalName;
  final TextEditingController idNumber;
  String? existingIdMasked;
  final TextEditingController address;
  final TextEditingController email;
  bool hasInterpreter;
  final TextEditingController interpreterName;
  final TextEditingController interpreterIdNumber;
  String? existingInterpreterIdMasked;

  void addListener(VoidCallback listener) {
    name.addListener(listener);
    idNumber.addListener(listener);
    address.addListener(listener);
    email.addListener(listener);
    interpreterName.addListener(listener);
    interpreterIdNumber.addListener(listener);
  }

  void dispose() {
    name.dispose();
    idNumber.dispose();
    address.dispose();
    email.dispose();
    interpreterName.dispose();
    interpreterIdNumber.dispose();
  }
}

class CeaAgreementEditorScreen extends StatefulWidget {
  const CeaAgreementEditorScreen({
    super.key,
    required this.tenancyId,
    required this.defaults,
    this.existing,
    this.api,
    this.documentFile,
  });

  final String tenancyId;
  final CeaPackDefaults defaults;
  final CeaAgencyAgreement? existing;
  final Api? api;
  final DocumentFile? documentFile;

  @override
  State<CeaAgreementEditorScreen> createState() =>
      _CeaAgreementEditorScreenState();
}

class _CeaAgreementEditorScreenState extends State<CeaAgreementEditorScreen> {
  late final _api = widget.api ?? Api();
  late final _docs = widget.documentFile ?? DocumentFile();
  final _formKey = GlobalKey<FormState>();

  CeaAgencyAgreement? _agreement;
  String? _originalRole;
  String? _originalSalespersonName;
  String? _existingSalespersonIdMasked;
  late String _savedAdditionalTerms;
  String? _savedAdditionalTermsDate;
  bool _rentalWordsEditedManually = false;
  late String _formCode;
  late bool _isRenewalAgreement;
  late DateTime _agreementDate;
  late bool _commencementOnAgreementDate;
  late DateTime _commencementDate;
  late DateTime _expiryDate;

  final List<_ClientDraft> _clients = [];

  late final TextEditingController _renewalOrdinal;
  late final TextEditingController _propertyDescription;
  late final TextEditingController _eaName;
  late final TextEditingController _eaLicence;
  late final TextEditingController _eaAddress;
  late final TextEditingController _expectedRentalNumeric;
  late final TextEditingController _expectedRentalWords;
  late final TextEditingController _expectedRentalPeriod;
  late final TextEditingController _leasePeriod;
  late String _commissionMode;
  late final TextEditingController _fixedAmount;
  late final TextEditingController _rentEquivalent;
  late final TextEditingController _leaseRecord;
  late bool _gstPayable;
  late String _gstTreatment;
  late bool _renewalCommissionPayable;
  late final TextEditingController _renewalCommOrdinal;
  late String _renewalCommMode;
  late final TextEditingController _renewalCommFixed;
  late final TextEditingController _renewalCommRentEquiv;
  late final TextEditingController _renewalCommLeasePeriod;
  late bool _hasConflict;
  late final TextEditingController _conflictDetails;
  late bool _coBrokingAllowed;
  late String _landlordWarranty;
  late final TextEditingController _additionalTerms;
  late String _salespersonCapacity;
  late final TextEditingController _spName;
  late final TextEditingController _spIdNumber;
  late final TextEditingController _spAddress;
  late final TextEditingController _spRegNo;
  late final TextEditingController _spPhone;

  bool _saving = false;
  bool _dirty = false;
  String? _error;

  void _markDirty() {
    if (!_dirty) _dirty = true;
  }

  void _setError(String message) {
    setState(() => _error = message);
    ScaffoldMessenger.maybeOf(context)
      ?..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(message)));
  }

  bool get _isExclusive => _formCode == 'FORM_7' || _formCode == 'FORM_8';
  bool get _isLandlordForm => _formCode == 'FORM_3' || _formCode == 'FORM_7';
  String get _currentRole => _isLandlordForm ? 'LANDLORD' : 'TENANT';
  bool get _isForm7 => _formCode == 'FORM_7';
  bool get _isEditable => _agreement == null || _agreement!.status == 'DRAFT';

  bool _canReuseClientId(_ClientDraft client) {
    final masked = client.existingIdMasked;
    if (masked == null || masked.isEmpty) return false;
    if (_originalRole == null || _originalRole != _currentRole) return false;
    final original = client.originalName?.trim().toLowerCase();
    final current = client.name.text.trim().toLowerCase();
    return original != null && original.isNotEmpty && original == current;
  }

  bool get _canReuseSalespersonId {
    final masked = _existingSalespersonIdMasked;
    if (masked == null || masked.isEmpty) return false;
    final original = _originalSalespersonName?.trim().toLowerCase();
    final current = _spName.text.trim().toLowerCase();
    return original != null && original.isNotEmpty && original == current;
  }

  String? _idNumberError(String? value, {required bool canReuse}) {
    final trimmed = value?.trim() ?? '';
    if (trimmed.isEmpty && canReuse) return null;
    if (trimmed.length < 4) {
      return 'Enter at least 4 characters';
    }
    final alnumCount = RegExp(r'[A-Za-z0-9]').allMatches(trimmed).length;
    if (alnumCount < 4) {
      return 'Enter at least 4 letters or digits';
    }
    return null;
  }

  String? _positiveAmountError(String? value, String emptyMessage) {
    final cleaned = stripSgdCurrencyPrefix(value ?? '');
    if (cleaned.isEmpty) return emptyMessage;
    if (!RegExp(r'^\d{1,9}(\.\d{1,2})?$').hasMatch(cleaned)) {
      return 'Enter a valid positive SGD amount';
    }
    final parsed = double.tryParse(cleaned);
    if (parsed == null || parsed <= 0) {
      return 'Amount must be greater than zero';
    }
    return null;
  }

  bool _hasDuplicateClientEmail(int index, String normalizedEmail) {
    if (normalizedEmail.isEmpty) return false;
    for (var j = 0; j < _clients.length; j++) {
      if (j == index) continue;
      if (_clients[j].email.text.trim().toLowerCase() == normalizedEmail) {
        return true;
      }
    }
    return false;
  }

  String? _validateClientEmail(int index, String? value) {
    final trimmed = value?.trim() ?? '';
    if (trimmed.isEmpty) return null;
    if (!RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch(trimmed)) {
      return 'Enter a valid email address';
    }
    if (_hasDuplicateClientEmail(index, trimmed.toLowerCase())) {
      return 'Each client must have a different email address';
    }
    return null;
  }

  String? _duplicateClientEmailMessage() {
    final seen = <String>{};
    for (final client in _clients) {
      final email = client.email.text.trim().toLowerCase();
      if (email.isEmpty) continue;
      if (!seen.add(email)) {
        return 'Each client must have a different email address.';
      }
    }
    return null;
  }

  DateTime get _effectiveCommencement =>
      _commencementOnAgreementDate ? _agreementDate : _commencementDate;

  DateTime get _maxExpiry => maxExclusiveExpiryDate(_effectiveCommencement);

  @override
  void initState() {
    super.initState();
    final existing = widget.existing;
    _agreement = existing;
    _originalRole = existing?.clientRole;
    _originalSalespersonName = existing?.payload.salesperson.name;
    _existingSalespersonIdMasked = existing?.payload.salesperson.idNumberMasked;
    _savedAdditionalTerms = (existing?.payload.additionalTerms ?? '').trim();
    _savedAdditionalTermsDate = existing?.payload.additionalTermsDate;
    final now = DateTime.now();
    final today = DateTime.utc(now.year, now.month, now.day);

    _formCode = existing?.formCode ?? 'FORM_3';
    _isRenewalAgreement = existing?.isRenewalAgreement ?? false;
    _agreementDate = parseCeaIsoDate(existing?.agreementDate) ?? today;
    _commencementOnAgreementDate =
        existing?.payload.commencementOnAgreementDate ?? true;
    _commencementDate =
        parseCeaIsoDate(existing?.commencementDate) ?? _agreementDate;
    final maxEnd = maxExclusiveExpiryDate(_effectiveCommencement);
    final parsedExpiry = parseCeaIsoDate(existing?.expiryDate);
    _expiryDate = parsedExpiry != null && !parsedExpiry.isAfter(maxEnd)
        ? parsedExpiry
        : maxEnd;

    _renewalOrdinal = TextEditingController(
      text: existing?.renewalOrdinal ?? '1st',
    );
    _propertyDescription = TextEditingController(
      text: existing?.payload.propertyDescription ??
          widget.defaults.propertyAddress,
    );
    _eaName = TextEditingController(
      text: existing?.payload.estateAgent.name ??
          widget.defaults.estateAgent.name,
    );
    _eaLicence = TextEditingController(
      text: existing?.payload.estateAgent.licenceNo ??
          widget.defaults.estateAgent.licenceNo,
    );
    _eaAddress = TextEditingController(
      text: existing?.payload.estateAgent.address ??
          widget.defaults.estateAgent.address,
    );
    final defaultMonthlyRent =
        (double.tryParse(widget.defaults.monthlyRent.trim()) ?? 0) > 0
        ? widget.defaults.monthlyRent.trim()
        : '';
    _expectedRentalNumeric = TextEditingController(
      text: existing?.payload.expectedRental?.amountNumeric ?? defaultMonthlyRent,
    );
    final initialWords = existing?.payload.expectedRental?.amountWords ?? '';
    _rentalWordsEditedManually = initialWords.trim().isNotEmpty;
    _expectedRentalWords = TextEditingController(text: initialWords);
    _expectedRentalPeriod = TextEditingController(
      text: existing?.payload.expectedRental?.period ?? 'month',
    );
    _leasePeriod = TextEditingController(
      text: existing?.payload.commission.leasePeriod ??
          _inferLeasePeriodLabel(
            widget.defaults.rentalStartDate,
            widget.defaults.rentalEndDate,
          ),
    );
    _commissionMode = existing?.payload.commission.mode ?? 'RENT_EQUIVALENT';
    _fixedAmount = TextEditingController(
      text: existing?.payload.commission.fixedAmount ?? '',
    );
    _rentEquivalent = TextEditingController(
      text: existing?.payload.commission.rentEquivalent ?? '1 month',
    );
    _leaseRecord = TextEditingController(
      text: existing?.payload.commission.leaseRecord ?? '',
    );
    _gstPayable = existing?.payload.commission.gstPayable ?? true;
    _gstTreatment = existing?.payload.commission.gstTreatment ?? 'EXCLUSIVE';
    _renewalCommissionPayable =
        existing?.payload.commission.renewalPayable ?? false;
    _renewalCommOrdinal = TextEditingController(
      text: existing?.payload.commission.renewalOrdinal ?? '1st',
    );
    _renewalCommMode =
        existing?.payload.commission.renewalMode ?? 'RENT_EQUIVALENT';
    _renewalCommFixed = TextEditingController(
      text: existing?.payload.commission.renewalFixedAmount ?? '',
    );
    _renewalCommRentEquiv = TextEditingController(
      text: existing?.payload.commission.renewalRentEquivalent ?? '0.5 month',
    );
    _renewalCommLeasePeriod = TextEditingController(
      text: existing?.payload.commission.renewalLeasePeriod ?? '12 months',
    );
    _hasConflict = existing?.payload.hasConflict ?? false;
    _conflictDetails = TextEditingController(
      text: existing?.payload.conflictDetails ?? '',
    );
    _coBrokingAllowed = existing?.payload.coBrokingAllowed ?? true;
    _landlordWarranty = existing?.payload.landlordWarranty ?? 'OWNER';
    _additionalTerms = TextEditingController(
      text: existing?.payload.additionalTerms ?? '',
    );
    _salespersonCapacity =
        existing?.payload.salesperson.capacity ?? 'SALESPERSON';
    _spName = TextEditingController(
      text: existing?.payload.salesperson.name ??
          widget.defaults.salesperson.name,
    );
    _spIdNumber = TextEditingController();
    _spAddress = TextEditingController(
      text: existing?.payload.salesperson.address ??
          widget.defaults.estateAgent.address,
    );
    _spRegNo = TextEditingController(
      text: existing?.payload.salesperson.registrationNo ??
          widget.defaults.salesperson.registrationNo,
    );
    _spPhone = TextEditingController(
      text: existing?.payload.salesperson.telephone ??
          widget.defaults.salesperson.telephone,
    );

    if (existing != null && existing.payload.clients.isNotEmpty) {
      for (final c in existing.payload.clients) {
        _clients.add(
          _ClientDraft(
            slot: c.slot,
            name: c.name,
            originalName: c.name,
            existingIdMasked: c.idNumberMasked,
            address: c.address,
            email: c.email ?? '',
            hasInterpreter: c.hasInterpreter,
            interpreterName: c.interpreterName ?? '',
            existingInterpreterIdMasked: c.interpreterIdNumberMasked,
          ),
        );
      }
    } else {
      final party = _isLandlordForm
          ? widget.defaults.landlord
          : widget.defaults.tenant;
      _clients.add(
        _ClientDraft(
          slot: 1,
          name: party.name,
          address: widget.defaults.propertyAddress,
          email: party.email ?? '',
        ),
      );
    }
    for (final c in _clients) {
      c.addListener(_markDirty);
    }
    for (final controller in [
      _renewalOrdinal,
      _propertyDescription,
      _eaName,
      _eaLicence,
      _eaAddress,
      _expectedRentalNumeric,
      _expectedRentalWords,
      _expectedRentalPeriod,
      _leasePeriod,
      _fixedAmount,
      _rentEquivalent,
      _leaseRecord,
      _renewalCommOrdinal,
      _renewalCommFixed,
      _renewalCommRentEquiv,
      _renewalCommLeasePeriod,
      _conflictDetails,
      _additionalTerms,
      _spName,
      _spIdNumber,
      _spAddress,
      _spRegNo,
      _spPhone,
    ]) {
      controller.addListener(_markDirty);
    }
  }

  @override
  void dispose() {
    for (final c in _clients) {
      c.dispose();
    }
    for (final controller in [
      _renewalOrdinal,
      _propertyDescription,
      _eaName,
      _eaLicence,
      _eaAddress,
      _expectedRentalNumeric,
      _expectedRentalWords,
      _expectedRentalPeriod,
      _leasePeriod,
      _fixedAmount,
      _rentEquivalent,
      _leaseRecord,
      _renewalCommOrdinal,
      _renewalCommFixed,
      _renewalCommRentEquiv,
      _renewalCommLeasePeriod,
      _conflictDetails,
      _additionalTerms,
      _spName,
      _spIdNumber,
      _spAddress,
      _spRegNo,
      _spPhone,
    ]) {
      controller.dispose();
    }
    super.dispose();
  }

  void _clampExclusiveExpiry() {
    final start = _effectiveCommencement;
    final maxEnd = maxExclusiveExpiryDate(start);
    if (_expiryDate.isAfter(maxEnd)) {
      _expiryDate = maxEnd;
    } else if (_expiryDate.isBefore(start)) {
      _expiryDate = maxEnd;
    }
  }

  void _selectForm(String nextCode) {
    if (!_isEditable || nextCode == _formCode) return;
    HapticFeedback.selectionClick();
    final wasLandlord = _isLandlordForm;
    setState(() {
      _formCode = nextCode;
      _dirty = true;
      _error = null;
      _clampExclusiveExpiry();
      final isNowLandlord = _isLandlordForm;
      if (_agreement == null &&
          wasLandlord != isNowLandlord &&
          _clients.isNotEmpty) {
        final target = isNowLandlord
            ? widget.defaults.landlord
            : widget.defaults.tenant;
        _clients.first.name.text = target.name;
        _clients.first.email.text = target.email ?? '';
        _clients.first.idNumber.clear();
      }
    });
  }

  Future<void> _pickDate({
    required DateTime initial,
    required DateTime firstDate,
    required DateTime lastDate,
    required ValueChanged<DateTime> onPicked,
  }) async {
    final localFirst = DateTime(firstDate.year, firstDate.month, firstDate.day);
    final localLast = DateTime(lastDate.year, lastDate.month, lastDate.day);
    final localInitial = DateTime(initial.year, initial.month, initial.day);
    final clampedInitial = localInitial.isBefore(localFirst)
        ? localFirst
        : localInitial.isAfter(localLast)
        ? localLast
        : localInitial;
    final picked = await showDatePicker(
      context: context,
      initialDate: clampedInitial,
      firstDate: localFirst,
      lastDate: localLast,
    );
    if (picked != null && mounted) {
      _markDirty();
      onPicked(DateTime.utc(picked.year, picked.month, picked.day));
    }
  }

  Map<String, dynamic> _buildPayload() {
    final startIso = formatCeaIsoDate(_effectiveCommencement);
    final expiryIso = formatCeaIsoDate(_expiryDate);
    final cleanedExpectedRental = stripSgdCurrencyPrefix(
      _expectedRentalNumeric.text,
    );
    final expectedWords = _expectedRentalWords.text.trim().isNotEmpty
        ? _expectedRentalWords.text.trim()
        : sgdAmountToWords(cleanedExpectedRental);
    final currentTerms = _additionalTerms.text.trim();
    final String? computedAdditionalTermsDate;
    if (currentTerms != _savedAdditionalTerms) {
      computedAdditionalTermsDate = currentTerms.isEmpty
          ? null
          : _singaporeTodayIso();
    } else {
      computedAdditionalTermsDate = _savedAdditionalTermsDate;
    }
    return {
      'formCode': _formCode,
      'isRenewalAgreement': _isExclusive ? _isRenewalAgreement : false,
      'renewalOrdinal': _isExclusive && _isRenewalAgreement
          ? _renewalOrdinal.text.trim()
          : null,
      'agreementDate': formatCeaIsoDate(_agreementDate),
      'commencementOnAgreementDate': _isExclusive
          ? _commencementOnAgreementDate
          : true,
      if (_isExclusive) 'commencementDate': startIso,
      if (_isExclusive) 'expiryDate': expiryIso,
      'clients': [
        for (var i = 0; i < _clients.length; i++)
          {
            'slot': i + 1,
            'name': _clients[i].name.text.trim(),
            if (_clients[i].idNumber.text.trim().isNotEmpty)
              'idNumber': _clients[i].idNumber.text.trim(),
            'address': _clients[i].address.text.trim(),
            'email': _clients[i].email.text.trim().isEmpty
                ? null
                : _clients[i].email.text.trim(),
            'hasInterpreter': _clients[i].hasInterpreter,
            'interpreterName': _clients[i].hasInterpreter
                ? _clients[i].interpreterName.text.trim()
                : null,
            if (_clients[i].hasInterpreter &&
                _clients[i].interpreterIdNumber.text.trim().isNotEmpty)
              'interpreterIdNumber': _clients[i].interpreterIdNumber.text
                  .trim(),
          },
      ],
      'estateAgent': {
        'name': _eaName.text.trim(),
        'licenceNo': _eaLicence.text.trim(),
        'address': _eaAddress.text.trim(),
      },
      'propertyDescription': _propertyDescription.text.trim(),
      if (_isForm7)
        'expectedRental': {
          'amountWords': expectedWords,
          'amountNumeric': cleanedExpectedRental,
          'period': _expectedRentalPeriod.text.trim(),
        },
      'commission': {
        'leasePeriod': _leasePeriod.text.trim(),
        'mode': _commissionMode,
        'fixedAmount': _commissionMode == 'FIXED_AMOUNT'
            ? stripSgdCurrencyPrefix(_fixedAmount.text)
            : null,
        'rentEquivalent': _commissionMode == 'RENT_EQUIVALENT'
            ? _rentEquivalent.text.trim()
            : null,
        'gstPayable': _gstPayable,
        'gstTreatment': _gstPayable ? _gstTreatment : null,
        if (!_isExclusive)
          'leaseRecord': _leaseRecord.text.trim().isEmpty
              ? null
              : _leaseRecord.text.trim(),
        'renewalPayable': _renewalCommissionPayable,
        'renewalOrdinal': _renewalCommissionPayable
            ? _renewalCommOrdinal.text.trim()
            : null,
        'renewalMode': _renewalCommissionPayable ? _renewalCommMode : null,
        'renewalFixedAmount':
            _renewalCommissionPayable && _renewalCommMode == 'FIXED_AMOUNT'
            ? stripSgdCurrencyPrefix(_renewalCommFixed.text)
            : null,
        'renewalRentEquivalent':
            _renewalCommissionPayable && _renewalCommMode == 'RENT_EQUIVALENT'
            ? _renewalCommRentEquiv.text.trim()
            : null,
        'renewalLeasePeriod': _renewalCommissionPayable
            ? _renewalCommLeasePeriod.text.trim()
            : null,
      },
      'disclosure': {
        'hasConflict': _hasConflict,
        'conflictDetails': _hasConflict ? _conflictDetails.text.trim() : null,
      },
      'coBroking': {'allowed': _coBrokingAllowed},
      if (_isLandlordForm) 'landlordWarranty': _landlordWarranty,
      'additionalTerms': currentTerms.isEmpty ? null : currentTerms,
      'additionalTermsDate': computedAdditionalTermsDate,
      'salesperson': {
        'capacity': _salespersonCapacity,
        'name': _spName.text.trim(),
        if (_spIdNumber.text.trim().isNotEmpty)
          'idNumber': _spIdNumber.text.trim(),
        'address': _spAddress.text.trim(),
        'registrationNo': _spRegNo.text.trim(),
        'telephone': _spPhone.text.trim(),
      },
    };
  }

  Future<bool> _saveDraft({bool showSnack = true}) async {
    FocusManager.instance.primaryFocus?.unfocus();
    if (_saving || !_isEditable) return true;
    final duplicateEmailError = _duplicateClientEmailMessage();
    if (!(_formKey.currentState?.validate() ?? true)) {
      _setError(
        duplicateEmailError ??
            'Please check the highlighted fields before saving.',
      );
      return false;
    }
    if (duplicateEmailError != null) {
      _setError(duplicateEmailError);
      return false;
    }
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      final body = _buildPayload();
      final saved = _agreement == null
          ? await _api.createCeaAgreement(widget.tenancyId, body)
          : await _api.updateCeaAgreement(_agreement!.id, body);
      if (!mounted) return false;
      setState(() {
        _agreement = saved;
        _originalRole = saved.clientRole;
        _originalSalespersonName = saved.payload.salesperson.name;
        _existingSalespersonIdMasked = saved.payload.salesperson.idNumberMasked;
        _savedAdditionalTerms = (saved.payload.additionalTerms ?? '').trim();
        _savedAdditionalTermsDate = saved.payload.additionalTermsDate;
        for (var i = 0; i < _clients.length; i++) {
          final matched = saved.payload.clients
              .where((c) => c.slot == i + 1)
              .firstOrNull;
          if (matched != null) {
            _clients[i].originalName = matched.name;
            if (matched.idNumberMasked.isNotEmpty) {
              _clients[i].existingIdMasked = matched.idNumberMasked;
              _clients[i].idNumber.clear();
            }
            if (matched.interpreterIdNumberMasked != null &&
                matched.interpreterIdNumberMasked!.isNotEmpty) {
              _clients[i].existingInterpreterIdMasked =
                  matched.interpreterIdNumberMasked;
              _clients[i].interpreterIdNumber.clear();
            }
          }
        }
        if (saved.payload.salesperson.idNumberMasked != null &&
            saved.payload.salesperson.idNumberMasked!.isNotEmpty) {
          _spIdNumber.clear();
        }
        _dirty = false;
      });
      if (showSnack) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Saved CEA ${saved.shortTitle} draft.')),
        );
      }
      return true;
    } catch (error) {
      if (mounted) _setError(plainError(error));
      return false;
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _signInPerson({
    required String role,
    int? slot,
    required String signerName,
  }) async {
    if (_saving) return;
    if (_isEditable && (_dirty || _agreement == null)) {
      final savedOk = await _saveDraft(showSnack: false);
      if (!savedOk || !mounted) return;
    }
    final current = _agreement;
    if (current == null) return;

    String? interpreterImageData;
    if (role == 'CLIENT' && slot != null) {
      final client = current.payload.clients
          .where((c) => c.slot == slot)
          .firstOrNull;
      if (client != null && client.hasInterpreter) {
        final interpreterLabel =
            (client.interpreterName?.trim().isNotEmpty == true)
            ? client.interpreterName!.trim()
            : 'Interpreter';
        final interpreterSigned = await Navigator.of(context).push<bool>(
          MaterialPageRoute(
            builder: (_) => SignatureScreen.capture(
              name: interpreterLabel,
              role: 'INTERPRETER',
              customTitle: 'Interpreter: $interpreterLabel',
              customPrompt:
                  'Interpreter signs below to confirm CEA ${current.shortTitle} was interpreted to $signerName before the client signs.',
              onSignatureCaptured: (imageData) async {
                interpreterImageData = imageData;
              },
            ),
          ),
        );
        if (interpreterSigned != true ||
            interpreterImageData == null ||
            !mounted) {
          return;
        }
      }
    }

    final confirmedInitials = await showKiviloDrawer<String>(
      context: context,
      builder: (_) => _InitialsConfirmDrawer(
        signerName: signerName,
        initialValue: _defaultCeaInitials(signerName),
        formShortTitle: current.shortTitle,
      ),
    );
    if (confirmedInitials == null || !mounted) return;

    final signed = await Navigator.of(context).push<bool>(
      MaterialPageRoute(
        builder: (_) => SignatureScreen.capture(
          name: signerName,
          role: role,
          customTitle: role == 'SALESPERSON'
              ? 'Salesperson signature'
              : 'Client signature',
          customPrompt:
              'Sign below for CEA ${current.shortTitle}. Your signature and initials ($confirmedInitials) will be placed on the official PDF.',
          onSignatureCaptured: (imageData) async {
            final updated = await _api.signCeaAgreement(current.id, {
              'role': role,
              if (role == 'CLIENT' && slot != null) 'slot': slot,
              'imageData': imageData,
              'initialsText': confirmedInitials,
              if (current.updatedAt != null)
                'expectedUpdatedAt': current.updatedAt!
                    .toUtc()
                    .toIso8601String(),
              'interpreterImageData': ?interpreterImageData,
            });
            if (mounted) setState(() => _agreement = updated);
          },
        ),
      ),
    );
    if (signed == true && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Signature recorded for $signerName.')),
      );
    }
  }

  Future<void> _sendSigningLinks() async {
    if (_saving) return;
    if (_isEditable && (_dirty || _agreement == null)) {
      final savedOk = await _saveDraft(showSnack: false);
      if (!savedOk || !mounted) return;
    }
    final current = _agreement;
    if (current == null) return;
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      final result = await _api.sendCeaAgreement(current.id);
      if (!mounted) return;
      setState(() => _agreement = result.agreement);
      await _showSigningLinksDrawer(
        title: 'Signing links ready',
        links: result.signingLinks,
        docLabel: 'CEA ${result.agreement.shortTitle} Estate Agency Agreement',
      );
    } catch (error) {
      if (mounted) _setError(plainError(error));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _showSigningLinksDrawer({
    required String title,
    required List<CeaSigningLink> links,
    required String docLabel,
  }) async {
    await showKiviloDrawer<void>(
      context: context,
      builder: (drawerContext) {
        final kivilo = drawerContext.kivilo;
        final text = Theme.of(drawerContext).textTheme;
        return KiviloDrawer(
          title: Text(title),
          content: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (links.isEmpty)
                const Text('All parties have already signed.')
              else
                for (var i = 0; i < links.length; i++) ...[
                  if (i > 0) const SizedBox(height: 12),
                  _TonalCard(
                    color: kivilo.surfaceRaised,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Text(links[i].name, style: text.titleSmall),
                        const SizedBox(height: 4),
                        Text(
                          links[i].emailed
                              ? 'Emailed to ${links[i].email}. You can also share the link on WhatsApp.'
                              : 'Share this signing link directly with ${links[i].name}.',
                          style: text.bodySmall?.copyWith(
                            color: kivilo.inkSecondary,
                          ),
                        ),
                        const SizedBox(height: 10),
                        KiviloButtonRow(
                          spacing: 8,
                          children: [
                            FilledButton.tonalIcon(
                              style: _tonalButtonStyle(
                                drawerContext,
                                onCard: false,
                              ),
                              onPressed: () => SharePlus.instance.share(
                                ShareParams(
                                  text:
                                      'Hi ${links[i].name}, please review and sign the $docLabel here: ${links[i].url}',
                                ),
                              ),
                              icon: const Icon(Icons.share_outlined, size: 16),
                              label: const Text(
                                'Share link',
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                              ),
                            ),
                            FilledButton.tonalIcon(
                              style: _tonalButtonStyle(
                                drawerContext,
                                onCard: false,
                              ),
                              onPressed: () => shareOnWhatsApp(
                                'Hi ${links[i].name}, please review and sign the $docLabel here: ${links[i].url}',
                              ),
                              icon: const Icon(Icons.open_in_new, size: 16),
                              label: const Text(
                                'WhatsApp',
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ],
            ],
          ),
          actions: [
            FilledButton(
              onPressed: () => Navigator.of(drawerContext).pop(),
              child: const Text('Done'),
            ),
          ],
        );
      },
    );
  }

  Future<void> _openPdf({required bool share}) async {
    final current = _agreement;
    if (current == null || _saving) return;
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      final pdf = await _api.ceaAgreementPdfUrl(current.id);
      if (!mounted) return;
      if (share) {
        final file = await _docs.download(
          pdf.url,
          fileName: pdf.filename,
          mimeType: 'application/pdf',
        );
        await SharePlus.instance.share(
          ShareParams(
            files: [XFile(file.path, mimeType: 'application/pdf')],
            text: 'CEA ${current.shortTitle} Estate Agency Agreement',
          ),
        );
      } else {
        await _docs.open(
          context,
          url: pdf.url,
          fileName: pdf.filename,
          mimeType: 'application/pdf',
        );
      }
    } catch (error) {
      if (mounted) _setError(plainError(error));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _confirmAndVoid() async {
    final current = _agreement;
    if (current == null || _saving) return;
    final confirmed = await showKiviloDrawer<bool>(
      context: context,
      builder: (drawerContext) => KiviloDrawer(
        title: const Text('Void this agreement?'),
        content: Text(
          'Voiding permanently cancels CEA ${current.shortTitle} and invalidates any signing links. You can prepare a new form afterwards.',
          style: Theme.of(drawerContext).textTheme.bodyMedium,
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(drawerContext).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            style: kiviloDangerFilled,
            onPressed: () => Navigator.of(drawerContext).pop(true),
            child: const Text('Void agreement'),
          ),
        ],
      ),
    );
    if (confirmed == true && mounted) {
      await _agreementAction('void');
    }
  }

  Future<void> _agreementAction(String action) async {
    final current = _agreement;
    if (current == null || _saving) return;
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      final updated = await _api.updateCeaAgreement(current.id, {
        'action': action,
      });
      if (mounted) setState(() => _agreement = updated);
    } catch (error) {
      if (mounted) _setError(plainError(error));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  String? _requiredText(String? value, String message) =>
      (value?.trim().isEmpty ?? true) ? message : null;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final agreement = _agreement;
    final (statusFill, statusInk) = _ceaStatusColors(
      kivilo,
      agreement?.status ?? 'DRAFT',
    );

    return Scaffold(
      appBar: AppBar(
        title: Text(
          agreement == null
              ? 'Prepare CEA form'
              : 'CEA ${agreement.shortTitle}',
        ),
      ),
      bottomNavigationBar: _isEditable
          ? _BorderlessFooter(
              child: FilledButton(
                onPressed: _saving ? null : _saveDraft,
                child: Text(_saving ? 'Saving…' : 'Save draft'),
              ),
            )
          : null,
      body: KiviloContent(
        maxWidth: 720,
        child: Form(
          key: _formKey,
          child: ListView(
            padding: kiviloScreenPadding,
            children: [
              if (agreement != null) ...[
                _TonalCard(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Row(
                        children: [
                          Expanded(
                            child: Text(
                              agreement.fullLabel,
                              style: text.titleMedium,
                            ),
                          ),
                          const SizedBox(width: 8),
                          _CeaPill(
                            label: _ceaStatusLabel(agreement.status),
                            fill: statusFill,
                            ink: statusInk,
                          ),
                        ],
                      ),
                      const SizedBox(height: 12),
                      KiviloButtonRow(
                        spacing: 8,
                        children: [
                          FilledButton.tonalIcon(
                            style: _tonalButtonStyle(context),
                            onPressed: _saving
                                ? null
                                : () => _openPdf(share: false),
                            icon: const Icon(
                              Icons.description_outlined,
                              size: 16,
                            ),
                            label: const Text(
                              'View official PDF',
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                          FilledButton.tonalIcon(
                            style: _tonalButtonStyle(context),
                            onPressed: _saving
                                ? null
                                : () => _openPdf(share: true),
                            icon: const Icon(Icons.share_outlined, size: 16),
                            label: const Text(
                              'Share PDF',
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                        ],
                      ),
                      if (agreement.status != 'COMPLETED' &&
                          agreement.status != 'VOIDED') ...[
                        const SizedBox(height: 14),
                        Divider(height: 1, color: kivilo.hairline),
                        const SizedBox(height: 12),
                        Text('Signatures', style: text.titleSmall),
                        const SizedBox(height: 8),
                        _SignatureActionRow(
                          title: 'Salesperson: ${agreement.payload.salesperson.name}',
                          signed: agreement.salespersonSignature != null,
                          busy: _saving,
                          onSign: () => _signInPerson(
                            role: 'SALESPERSON',
                            signerName: agreement.payload.salesperson.name,
                          ),
                        ),
                        for (final client in agreement.payload.clients) ...[
                          const SizedBox(height: 8),
                          _SignatureActionRow(
                            title:
                                '${_isLandlordForm ? 'Landlord' : 'Tenant'} (${client.slot}): ${client.name}',
                            signed: agreement.hasClientSigned(client.slot),
                            busy: _saving,
                            onSign: () => _signInPerson(
                              role: 'CLIENT',
                              slot: client.slot,
                              signerName: client.name,
                            ),
                          ),
                        ],
                        const SizedBox(height: 12),
                        if (!_isEditable)
                          FilledButton.icon(
                            onPressed: _saving ? null : _sendSigningLinks,
                            icon: const Icon(Icons.mail_outline, size: 18),
                            label: const Text('Send signing link'),
                          )
                        else
                          FilledButton.tonalIcon(
                            style: _tonalButtonStyle(context),
                            onPressed: _saving ? null : _sendSigningLinks,
                            icon: const Icon(Icons.mail_outline, size: 18),
                            label: const Text('Send signing link'),
                          ),
                        if (agreement.status == 'AWAITING_SIGNATURE' &&
                            agreement.clientSignatures.isEmpty) ...[
                          const SizedBox(height: 8),
                          TextButton(
                            style: kiviloTertiaryStyle(context),
                            onPressed: _saving
                                ? null
                                : () => _agreementAction('recall'),
                            child: const Text('Recall to draft'),
                          ),
                        ],
                        TextButton(
                          style: kiviloTertiaryStyle(context),
                          onPressed: _saving ? null : _confirmAndVoid,
                          child: const Text('Void agreement'),
                        ),
                      ],
                    ],
                  ),
                ),
                const SizedBox(height: kiviloSectionGap),
              ],

              // 4-card CEA Form picker
              const KiviloSectionHeading(
                title: 'Prescribed CEA form',
                subtitle: 'Choose the exact statutory form for this appointment',
              ),
              const SizedBox(height: kiviloHeadingGap),
              _FormChoiceGrid(
                selected: _formCode,
                enabled: _isEditable && !_saving,
                onSelect: _selectForm,
              ),

              // Dates & Exclusive 3-month cap
              const SizedBox(height: kiviloSectionGap),
              const KiviloSectionHeading(title: 'Agreement dates'),
              const SizedBox(height: kiviloHeadingGap),
              _DateTile(
                label: 'Agreement date',
                value: formatCeaDisplayDate(_agreementDate),
                enabled: _isEditable && !_saving,
                onTap: () => _pickDate(
                  initial: _agreementDate,
                  firstDate: DateTime.utc(2020, 1, 1),
                  lastDate: DateTime.utc(2035, 12, 31),
                  onPicked: (date) => setState(() {
                    _agreementDate = date;
                    if (_commencementOnAgreementDate) {
                      _commencementDate = date;
                    }
                    _clampExclusiveExpiry();
                  }),
                ),
              ),
              if (_isExclusive) ...[
                const SizedBox(height: 12),
                SwitchListTile.adaptive(
                  contentPadding: EdgeInsets.zero,
                  value: _isRenewalAgreement,
                  onChanged: !_isEditable || _saving
                      ? null
                      : (v) => setState(() {
                          _isRenewalAgreement = v;
                          _dirty = true;
                        }),
                  title: const Text('Renewal of exclusive agreement'),
                ),
                if (_isRenewalAgreement) ...[
                  const SizedBox(height: 8),
                  TextFormField(
                    controller: _renewalOrdinal,
                    enabled: _isEditable && !_saving,
                    decoration: const InputDecoration(
                      labelText: 'Which renewal is this? (e.g. 1st, 2nd)',
                    ),
                    validator: (v) => _isExclusive && _isRenewalAgreement
                        ? _requiredText(v, 'Enter which renewal this is')
                        : null,
                  ),
                ],
                const SizedBox(height: 8),
                SwitchListTile.adaptive(
                  contentPadding: EdgeInsets.zero,
                  value: _commencementOnAgreementDate,
                  onChanged: !_isEditable || _saving
                      ? null
                      : (v) => setState(() {
                          _commencementOnAgreementDate = v;
                          _dirty = true;
                          _clampExclusiveExpiry();
                        }),
                  title: const Text('Commences on agreement date'),
                ),
                if (!_commencementOnAgreementDate) ...[
                  const SizedBox(height: 8),
                  _DateTile(
                    label: 'Commencement date',
                    value: formatCeaDisplayDate(_commencementDate),
                    enabled: _isEditable && !_saving,
                    onTap: () => _pickDate(
                      initial: _commencementDate,
                      firstDate: DateTime.utc(2020, 1, 1),
                      lastDate: DateTime.utc(2035, 12, 31),
                      onPicked: (date) => setState(() {
                        _commencementDate = date;
                        _clampExclusiveExpiry();
                      }),
                    ),
                  ),
                ],
                const SizedBox(height: 10),
                _DateTile(
                  label: 'Exclusive expiry date',
                  value: formatCeaDisplayDate(_expiryDate),
                  helper:
                      'Statutory cap: max 3 calendar months (latest ${formatCeaDisplayDate(_maxExpiry)})',
                  enabled: _isEditable && !_saving,
                  onTap: () => _pickDate(
                    initial: _expiryDate,
                    firstDate: _effectiveCommencement,
                    lastDate: _maxExpiry,
                    onPicked: (date) => setState(() {
                      _expiryDate = date;
                      _clampExclusiveExpiry();
                    }),
                  ),
                ),
              ],

              // Clients (up to 4)
              const SizedBox(height: kiviloSectionGap),
              KiviloSectionHeading(
                title: _isLandlordForm ? 'Landlord(s)' : 'Tenant(s)',
                subtitle: 'Up to 4 clients. ID numbers are encrypted at rest.',
              ),
              const SizedBox(height: kiviloHeadingGap),
              for (var i = 0; i < _clients.length; i++) ...[
                _TonalCard(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Row(
                        children: [
                          Expanded(
                            child: Text(
                              '${_isLandlordForm ? 'Landlord' : 'Tenant'} ${i + 1}',
                              style: text.titleSmall,
                            ),
                          ),
                          if (i > 0 && _isEditable)
                            IconButton(
                              onPressed: _saving
                                  ? null
                                  : () => setState(() {
                                      final removed = _clients.removeAt(i);
                                      removed.dispose();
                                      _dirty = true;
                                    }),
                              icon: const Icon(Icons.delete_outline, size: 20),
                            ),
                        ],
                      ),
                      const SizedBox(height: 10),
                      TextFormField(
                        controller: _clients[i].name,
                        enabled: _isEditable && !_saving,
                        onChanged: _clients[i].existingIdMasked != null
                            ? (_) => setState(() {})
                            : null,
                        decoration: const InputDecoration(labelText: 'Full name'),
                        validator: (v) => _requiredText(v, 'Enter client name'),
                      ),
                      const SizedBox(height: 10),
                      TextFormField(
                        controller: _clients[i].idNumber,
                        enabled: _isEditable && !_saving,
                        textCapitalization: TextCapitalization.characters,
                        decoration: InputDecoration(
                          labelText: 'NRIC, FIN, Passport or UEN',
                          hintText: _canReuseClientId(_clients[i])
                              ? 'On file (${_clients[i].existingIdMasked})'
                              : 'For example, S1234567D',
                        ),
                        validator: (v) => _idNumberError(
                          v,
                          canReuse: _canReuseClientId(_clients[i]),
                        ),
                      ),
                      const SizedBox(height: 10),
                      TextFormField(
                        controller: _clients[i].address,
                        enabled: _isEditable && !_saving,
                        decoration: const InputDecoration(labelText: 'Address'),
                        validator: (v) =>
                            _requiredText(v, 'Enter client address'),
                      ),
                      const SizedBox(height: 10),
                      TextFormField(
                        controller: _clients[i].email,
                        enabled: _isEditable && !_saving,
                        keyboardType: TextInputType.emailAddress,
                        decoration: const InputDecoration(
                          labelText: 'Email (for remote signing and signed copy)',
                        ),
                        validator: (v) => _validateClientEmail(i, v),
                      ),
                      const SizedBox(height: 6),
                      SwitchListTile.adaptive(
                        contentPadding: EdgeInsets.zero,
                        value: _clients[i].hasInterpreter,
                        onChanged: !_isEditable || _saving
                            ? null
                            : (v) => setState(() {
                                _clients[i].hasInterpreter = v;
                                _dirty = true;
                              }),
                        title: const Text('Client needs an interpreter'),
                      ),
                      if (_clients[i].hasInterpreter) ...[
                        const SizedBox(height: 8),
                        TextFormField(
                          controller: _clients[i].interpreterName,
                          enabled: _isEditable && !_saving,
                          textCapitalization: TextCapitalization.words,
                          decoration: const InputDecoration(
                            labelText: 'Interpreter full name',
                          ),
                          validator: (v) => _clients[i].hasInterpreter
                              ? _requiredText(v, 'Enter interpreter full name')
                              : null,
                        ),
                        const SizedBox(height: 10),
                        TextFormField(
                          controller: _clients[i].interpreterIdNumber,
                          enabled: _isEditable && !_saving,
                          textCapitalization: TextCapitalization.characters,
                          decoration: InputDecoration(
                            labelText: 'Interpreter NRIC, FIN or Passport',
                            hintText:
                                _clients[i].existingInterpreterIdMasked != null
                                ? 'On file (${_clients[i].existingInterpreterIdMasked})'
                                : 'For example, S1234567D',
                          ),
                          validator: (v) {
                            if (!_clients[i].hasInterpreter) return null;
                            return _idNumberError(
                              v,
                              canReuse:
                                  _clients[i].existingInterpreterIdMasked !=
                                  null,
                            );
                          },
                        ),
                      ],
                    ],
                  ),
                ),
                const SizedBox(height: 10),
              ],
              if (_isEditable && _clients.length < 4)
                FilledButton.tonalIcon(
                  style: _tonalButtonStyle(context, onCard: false),
                  onPressed: _saving
                      ? null
                      : () => setState(() {
                          final added = _ClientDraft(
                            slot: _clients.length + 1,
                            address: widget.defaults.propertyAddress,
                          )..addListener(_markDirty);
                          _clients.add(added);
                          _dirty = true;
                        }),
                  icon: const Icon(Icons.add, size: 18),
                  label: const Text('Add co-client'),
                ),

              // Property & Form 7 expected rental
              const SizedBox(height: kiviloSectionGap),
              const KiviloSectionHeading(title: 'Property & rental'),
              const SizedBox(height: kiviloHeadingGap),
              TextFormField(
                controller: _propertyDescription,
                enabled: _isEditable && !_saving,
                minLines: 2,
                maxLines: 3,
                decoration: const InputDecoration(
                  labelText: 'Property address or description',
                ),
                validator: (v) =>
                    _requiredText(v, 'Enter property description'),
              ),
              if (_isForm7) ...[
                const SizedBox(height: 12),
                TextFormField(
                  controller: _expectedRentalNumeric,
                  enabled: _isEditable && !_saving,
                  keyboardType: const TextInputType.numberWithOptions(
                    decimal: true,
                  ),
                  style: _tabularStyle,
                  onChanged: (value) {
                    if (!_rentalWordsEditedManually) {
                      final generated = sgdAmountToWords(value);
                      if (generated.isNotEmpty) {
                        _expectedRentalWords.text = generated;
                      }
                    }
                  },
                  decoration: const InputDecoration(
                    labelText: 'Expected rental (SGD figures)',
                  ),
                  validator: (v) => _isForm7
                      ? _positiveAmountError(v, 'Enter expected rental amount')
                      : null,
                ),
                const SizedBox(height: 10),
                TextFormField(
                  controller: _expectedRentalWords,
                  enabled: _isEditable && !_saving,
                  onChanged: (value) {
                    _rentalWordsEditedManually = value.trim().isNotEmpty;
                  },
                  decoration: const InputDecoration(
                    labelText: 'Expected rental in words',
                    hintText: 'For example, Four Thousand Five Hundred',
                  ),
                  validator: (v) {
                    if (!_isForm7) return null;
                    if ((v?.trim().isNotEmpty ?? false)) return null;
                    if (sgdAmountToWords(_expectedRentalNumeric.text).isNotEmpty) {
                      return null;
                    }
                    return 'Enter expected rental in words';
                  },
                ),
                const SizedBox(height: 10),
                TextFormField(
                  controller: _expectedRentalPeriod,
                  enabled: _isEditable && !_saving,
                  decoration: const InputDecoration(
                    labelText: 'Expected rental period (e.g. month)',
                  ),
                  validator: (v) => _isForm7
                      ? _requiredText(v, 'Enter rental period')
                      : null,
                ),
              ],

              // Commission & GST
              const SizedBox(height: kiviloSectionGap),
              const KiviloSectionHeading(title: 'Commission & GST'),
              const SizedBox(height: kiviloHeadingGap),
              TextFormField(
                controller: _leasePeriod,
                enabled: _isEditable && !_saving,
                decoration: const InputDecoration(
                  labelText: 'Lease period (for example, 24 months)',
                ),
                validator: (v) => _requiredText(v, 'Enter lease period'),
              ),
              const SizedBox(height: 12),
              KiviloSegmentedControl<String>(
                value: _commissionMode,
                options: const [
                  KiviloSegmentOption(
                    value: 'RENT_EQUIVALENT',
                    label: 'Portion of rent',
                  ),
                  KiviloSegmentOption(
                    value: 'FIXED_AMOUNT',
                    label: 'Fixed SGD',
                  ),
                ],
                onChanged: !_isEditable || _saving
                    ? null
                    : (v) {
                        if (v != null) {
                          setState(() {
                            _commissionMode = v;
                            _dirty = true;
                          });
                        }
                      },
              ),
              const SizedBox(height: 10),
              if (_commissionMode == 'RENT_EQUIVALENT')
                TextFormField(
                  controller: _rentEquivalent,
                  enabled: _isEditable && !_saving,
                  decoration: const InputDecoration(
                    labelText: 'Commission rate (e.g. 1 month or 0.5 month)',
                  ),
                  validator: (v) => _commissionMode == 'RENT_EQUIVALENT'
                      ? _requiredText(v, 'Enter commission rate')
                      : null,
                )
              else
                TextFormField(
                  controller: _fixedAmount,
                  enabled: _isEditable && !_saving,
                  style: _tabularStyle,
                  keyboardType: const TextInputType.numberWithOptions(
                    decimal: true,
                  ),
                  decoration: const InputDecoration(
                    labelText: 'Fixed commission (SGD)',
                  ),
                  validator: (v) => _commissionMode == 'FIXED_AMOUNT'
                      ? _positiveAmountError(v, 'Enter fixed commission amount')
                      : null,
                ),
              if (!_isExclusive) ...[
                const SizedBox(height: 12),
                TextFormField(
                  controller: _leaseRecord,
                  enabled: _isEditable && !_saving,
                  maxLength: 400,
                  decoration: const InputDecoration(
                    labelText: 'Lease record (optional)',
                    hintText: 'Reference or details of the lease concluded',
                    counterText: '',
                  ),
                ),
              ],
              const SizedBox(height: 12),
              SwitchListTile.adaptive(
                contentPadding: EdgeInsets.zero,
                value: _gstPayable,
                onChanged: !_isEditable || _saving
                    ? null
                    : (v) => setState(() {
                        _gstPayable = v;
                        _dirty = true;
                      }),
                title: const Text('GST payable on commission'),
              ),
              if (_gstPayable) ...[
                const SizedBox(height: 8),
                KiviloSegmentedControl<String>(
                  value: _gstTreatment,
                  options: const [
                    KiviloSegmentOption(
                      value: 'EXCLUSIVE',
                      label: 'Exclusive of GST',
                    ),
                    KiviloSegmentOption(
                      value: 'INCLUSIVE',
                      label: 'Inclusive of GST',
                    ),
                  ],
                  onChanged: !_isEditable || _saving
                      ? null
                      : (v) {
                          if (v != null) {
                            setState(() {
                              _gstTreatment = v;
                              _dirty = true;
                            });
                          }
                        },
                ),
              ],
              const SizedBox(height: 12),
              SwitchListTile.adaptive(
                contentPadding: EdgeInsets.zero,
                value: _renewalCommissionPayable,
                onChanged: !_isEditable || _saving
                    ? null
                    : (v) => setState(() {
                        _renewalCommissionPayable = v;
                        _dirty = true;
                      }),
                title: const Text('Further commission on lease renewal'),
              ),
              if (_renewalCommissionPayable) ...[
                const SizedBox(height: 8),
                TextFormField(
                  controller: _renewalCommOrdinal,
                  enabled: _isEditable && !_saving,
                  decoration: const InputDecoration(
                    labelText: 'Which renewal is this? (e.g. 1st, 2nd)',
                  ),
                  validator: (v) => _renewalCommissionPayable
                      ? _requiredText(v, 'Enter which renewal this applies to')
                      : null,
                ),
                const SizedBox(height: 10),
                KiviloSegmentedControl<String>(
                  value: _renewalCommMode,
                  options: const [
                    KiviloSegmentOption(
                      value: 'RENT_EQUIVALENT',
                      label: 'Portion of rent',
                    ),
                    KiviloSegmentOption(
                      value: 'FIXED_AMOUNT',
                      label: 'Fixed SGD',
                    ),
                  ],
                  onChanged: !_isEditable || _saving
                      ? null
                      : (v) {
                          if (v != null) {
                            setState(() {
                              _renewalCommMode = v;
                              _dirty = true;
                            });
                          }
                        },
                ),
                const SizedBox(height: 10),
                if (_renewalCommMode == 'RENT_EQUIVALENT')
                  TextFormField(
                    controller: _renewalCommRentEquiv,
                    enabled: _isEditable && !_saving,
                    decoration: const InputDecoration(
                      labelText: 'Renewal commission rate (e.g. 0.5 month)',
                    ),
                    validator: (v) =>
                        _renewalCommissionPayable &&
                            _renewalCommMode == 'RENT_EQUIVALENT'
                        ? _requiredText(v, 'Enter renewal commission rate')
                        : null,
                  )
                else
                  TextFormField(
                    controller: _renewalCommFixed,
                    enabled: _isEditable && !_saving,
                    style: _tabularStyle,
                    keyboardType: const TextInputType.numberWithOptions(
                      decimal: true,
                    ),
                    decoration: const InputDecoration(
                      labelText: 'Renewal fixed commission (SGD)',
                    ),
                    validator: (v) =>
                        _renewalCommissionPayable &&
                            _renewalCommMode == 'FIXED_AMOUNT'
                        ? _positiveAmountError(
                            v,
                            'Enter renewal fixed commission amount',
                          )
                        : null,
                  ),
                const SizedBox(height: 10),
                TextFormField(
                  controller: _renewalCommLeasePeriod,
                  enabled: _isEditable && !_saving,
                  decoration: const InputDecoration(
                    labelText: 'Renewal lease period',
                  ),
                  validator: (v) => _renewalCommissionPayable
                      ? _requiredText(v, 'Enter renewal lease period')
                      : null,
                ),
              ],

              // Disclosures, co-broking, warranty, additional terms
              const SizedBox(height: kiviloSectionGap),
              const KiviloSectionHeading(title: 'Disclosures & terms'),
              const SizedBox(height: kiviloHeadingGap),
              SwitchListTile.adaptive(
                contentPadding: EdgeInsets.zero,
                value: _hasConflict,
                onChanged: !_isEditable || _saving
                    ? null
                    : (v) => setState(() {
                        _hasConflict = v;
                        _dirty = true;
                      }),
                title: const Text('Conflict or potential conflict of interest'),
              ),
              if (_hasConflict) ...[
                const SizedBox(height: 8),
                TextFormField(
                  controller: _conflictDetails,
                  enabled: _isEditable && !_saving,
                  minLines: 2,
                  maxLines: 4,
                  decoration: const InputDecoration(
                    labelText: 'Conflict disclosure details',
                  ),
                  validator: (v) => _hasConflict
                      ? _requiredText(v, 'Enter conflict details')
                      : null,
                ),
              ],
              const SizedBox(height: 8),
              SwitchListTile.adaptive(
                contentPadding: EdgeInsets.zero,
                value: _coBrokingAllowed,
                onChanged: !_isEditable || _saving
                    ? null
                    : (v) => setState(() {
                        _coBrokingAllowed = v;
                        _dirty = true;
                      }),
                title: const Text('Co-broking allowed'),
              ),
              if (_isLandlordForm) ...[
                const SizedBox(height: 12),
                Text('Landlord warranty', style: text.titleSmall),
                const SizedBox(height: 8),
                KiviloSegmentedControl<String>(
                  value: _landlordWarranty,
                  options: const [
                    KiviloSegmentOption(value: 'OWNER', label: 'Owner'),
                    KiviloSegmentOption(
                      value: 'DULY_AUTHORISED',
                      label: 'Duly authorised',
                    ),
                  ],
                  onChanged: !_isEditable || _saving
                      ? null
                      : (v) {
                          if (v != null) {
                            setState(() {
                              _landlordWarranty = v;
                              _dirty = true;
                            });
                          }
                        },
                ),
              ],
              const SizedBox(height: 12),
              TextFormField(
                controller: _additionalTerms,
                enabled: _isEditable && !_saving,
                minLines: 2,
                maxLines: 5,
                decoration: const InputDecoration(
                  labelText: 'Additional terms (optional)',
                  helperText:
                      'Cannot conflict with or vary the prescribed CEA clauses.',
                ),
              ),

              // Estate agent & salesperson
              const SizedBox(height: kiviloSectionGap),
              const KiviloSectionHeading(title: 'Estate agent & salesperson'),
              const SizedBox(height: kiviloHeadingGap),
              TextFormField(
                controller: _eaName,
                enabled: _isEditable && !_saving,
                decoration: const InputDecoration(labelText: 'Estate Agent name'),
                validator: (v) => _requiredText(v, 'Enter Estate Agent name'),
              ),
              const SizedBox(height: 10),
              TextFormField(
                controller: _eaLicence,
                enabled: _isEditable && !_saving,
                decoration: const InputDecoration(
                  labelText: 'Estate Agent licence no',
                ),
                validator: (v) =>
                    _requiredText(v, 'Enter Estate Agent licence number'),
              ),
              const SizedBox(height: 10),
              TextFormField(
                controller: _eaAddress,
                enabled: _isEditable && !_saving,
                decoration: const InputDecoration(
                  labelText: 'Estate Agent address',
                ),
                validator: (v) =>
                    _requiredText(v, 'Enter Estate Agent address'),
              ),
              const SizedBox(height: 14),
              KiviloSegmentedControl<String>(
                value: _salespersonCapacity,
                options: const [
                  KiviloSegmentOption(
                    value: 'SALESPERSON',
                    label: 'Salesperson',
                  ),
                  KiviloSegmentOption(
                    value: 'ESTATE_AGENT',
                    label: 'Estate Agent',
                  ),
                ],
                onChanged: !_isEditable || _saving
                    ? null
                    : (v) {
                        if (v != null) {
                          setState(() {
                            _salespersonCapacity = v;
                            _dirty = true;
                          });
                        }
                      },
              ),
              const SizedBox(height: 10),
              TextFormField(
                controller: _spName,
                enabled: _isEditable && !_saving,
                onChanged: _existingSalespersonIdMasked != null
                    ? (_) => setState(() {})
                    : null,
                decoration: const InputDecoration(labelText: 'Salesperson name'),
                validator: (v) => _requiredText(v, 'Enter salesperson name'),
              ),
              const SizedBox(height: 10),
              TextFormField(
                controller: _spIdNumber,
                enabled: _isEditable && !_saving,
                textCapitalization: TextCapitalization.characters,
                decoration: InputDecoration(
                  labelText: 'Salesperson NRIC, FIN, Passport or UEN',
                  hintText: _canReuseSalespersonId
                      ? 'On file ($_existingSalespersonIdMasked)'
                      : 'For example, S1234567D',
                ),
                validator: (v) =>
                    _idNumberError(v, canReuse: _canReuseSalespersonId),
              ),
              const SizedBox(height: 10),
              TextFormField(
                controller: _spRegNo,
                enabled: _isEditable && !_saving,
                decoration: const InputDecoration(
                  labelText: 'CEA Registration no',
                ),
                validator: (v) =>
                    _requiredText(v, 'Enter CEA registration number'),
              ),
              const SizedBox(height: 10),
              TextFormField(
                controller: _spPhone,
                enabled: _isEditable && !_saving,
                keyboardType: TextInputType.phone,
                decoration: const InputDecoration(labelText: 'Telephone'),
                validator: (v) => _requiredText(v, 'Enter telephone number'),
              ),
              const SizedBox(height: 10),
              TextFormField(
                controller: _spAddress,
                enabled: _isEditable && !_saving,
                decoration: const InputDecoration(
                  labelText: 'Salesperson office address',
                ),
                validator: (v) => _requiredText(v, 'Enter office address'),
              ),
              if (_error != null) ...[
                const SizedBox(height: 16),
                KiviloNotice(tone: KiviloTone.error, child: Text(_error!)),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

class _FormChoiceGrid extends StatelessWidget {
  const _FormChoiceGrid({
    required this.selected,
    required this.enabled,
    required this.onSelect,
  });

  final String selected;
  final bool enabled;
  final ValueChanged<String> onSelect;

  static const _options = [
    ('FORM_3', 'Form 3', 'Non-Exclusive Landlord'),
    ('FORM_4', 'Form 4', 'Non-Exclusive Tenant'),
    ('FORM_7', 'Form 7', 'Exclusive Landlord (max 3m)'),
    ('FORM_8', 'Form 8', 'Exclusive Tenant (max 3m)'),
  ];

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    return LayoutBuilder(
      builder: (context, constraints) {
        final scale = MediaQuery.textScalerOf(context).scale(14) / 14;
        final singleColumn = constraints.maxWidth < 310 || scale >= 1.35;
        Widget card(String code, String title, String subtitle) {
          final isSelected = selected == code;
          return Material(
            color: isSelected ? kivilo.roseBlush : kivilo.surface,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(16),
              side: isSelected
                  ? BorderSide(color: kivilo.accent, width: 1.5)
                  : BorderSide.none,
            ),
            clipBehavior: Clip.antiAlias,
            child: InkWell(
              onTap: enabled ? () => onSelect(code) : null,
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            title,
                            style: text.titleSmall?.copyWith(
                              color: isSelected ? kivilo.accent : kivilo.ink,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ),
                        if (isSelected)
                          Icon(
                            Icons.check_circle_rounded,
                            size: 18,
                            color: kivilo.accent,
                          ),
                      ],
                    ),
                    const SizedBox(height: 4),
                    Text(
                      subtitle,
                      style: text.bodySmall?.copyWith(
                        color: kivilo.inkSecondary,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          );
        }

        if (singleColumn) {
          return Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              for (var i = 0; i < _options.length; i++) ...[
                if (i > 0) const SizedBox(height: 8),
                card(_options[i].$1, _options[i].$2, _options[i].$3),
              ],
            ],
          );
        }

        return Column(
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(
                  child: card(_options[0].$1, _options[0].$2, _options[0].$3),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: card(_options[1].$1, _options[1].$2, _options[1].$3),
                ),
              ],
            ),
            const SizedBox(height: 10),
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(
                  child: card(_options[2].$1, _options[2].$2, _options[2].$3),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: card(_options[3].$1, _options[3].$2, _options[3].$3),
                ),
              ],
            ),
          ],
        );
      },
    );
  }
}

class _DateTile extends StatelessWidget {
  const _DateTile({
    required this.label,
    required this.value,
    this.helper,
    required this.enabled,
    required this.onTap,
  });

  final String label;
  final String value;
  final String? helper;
  final bool enabled;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    return Material(
      color: kivilo.surface,
      borderRadius: BorderRadius.circular(14),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: enabled ? onTap : null,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
          child: Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      label,
                      style: text.labelMedium?.copyWith(
                        color: kivilo.inkSecondary,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      value,
                      style: text.titleSmall?.copyWith(
                        fontFeatures: const [FontFeature.tabularFigures()],
                      ),
                    ),
                    if (helper != null) ...[
                      const SizedBox(height: 3),
                      Text(
                        helper!,
                        style: text.bodySmall?.copyWith(
                          color: kivilo.inkSecondary,
                          fontFeatures: const [FontFeature.tabularFigures()],
                        ),
                      ),
                    ],
                  ],
                ),
              ),
              const SizedBox(width: 8),
              Icon(Icons.schedule_rounded, size: 18, color: kivilo.inkSubtle),
            ],
          ),
        ),
      ),
    );
  }
}

class _InitialsConfirmDrawer extends StatefulWidget {
  const _InitialsConfirmDrawer({
    required this.signerName,
    required this.initialValue,
    required this.formShortTitle,
  });

  final String signerName;
  final String initialValue;
  final String formShortTitle;

  @override
  State<_InitialsConfirmDrawer> createState() => _InitialsConfirmDrawerState();
}

class _InitialsConfirmDrawerState extends State<_InitialsConfirmDrawer> {
  late final _initials = TextEditingController(text: widget.initialValue);
  String? _error;

  @override
  void dispose() {
    _initials.dispose();
    super.dispose();
  }

  void _continue() {
    final trimmed = _initials.text.trim().toUpperCase();
    if (trimmed.isEmpty || trimmed.length > 8) {
      setState(() => _error = 'Enter 1 to 8 characters for initials.');
      return;
    }
    Navigator.of(context).pop(trimmed);
  }

  @override
  Widget build(BuildContext context) => KiviloDrawer(
    title: const Text('Confirm initials'),
    content: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          'Confirm ${widget.signerName}\'s initials to place on CEA ${widget.formShortTitle} before signing.',
          style: Theme.of(context).textTheme.bodyMedium,
        ),
        const SizedBox(height: 14),
        TextField(
          controller: _initials,
          maxLength: 8,
          textCapitalization: TextCapitalization.characters,
          onChanged: (_) {
            if (_error != null) setState(() => _error = null);
          },
          decoration: const InputDecoration(
            labelText: 'Signer initials',
            hintText: 'For example, TML',
            counterText: '',
          ),
        ),
        if (_error != null) ...[
          const SizedBox(height: 8),
          KiviloNotice(tone: KiviloTone.error, child: Text(_error!)),
        ],
      ],
    ),
    actions: [
      TextButton(
        onPressed: () => Navigator.of(context).pop(),
        child: const Text('Cancel'),
      ),
      FilledButton(
        onPressed: _continue,
        child: const Text('Continue to sign'),
      ),
    ],
  );
}

class _SignatureActionRow extends StatelessWidget {
  const _SignatureActionRow({
    required this.title,
    required this.signed,
    required this.busy,
    required this.onSign,
  });

  final String title;
  final bool signed;
  final bool busy;
  final VoidCallback onSign;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    return Row(
      children: [
        Icon(
          signed ? Icons.check_circle_rounded : Icons.draw_outlined,
          size: 18,
          color: signed ? kivilo.green : kivilo.inkSecondary,
        ),
        const SizedBox(width: 8),
        Expanded(child: Text(title, style: text.bodyMedium)),
        const SizedBox(width: 8),
        if (signed)
          Text(
            'Signed',
            style: text.labelMedium?.copyWith(
              color: kivilo.green,
              fontWeight: FontWeight.w600,
            ),
          )
        else
          TextButton(
            onPressed: busy ? null : onSign,
            child: const Text('Sign in person'),
          ),
      ],
    );
  }
}

// 3. CeaChecklistScreen (Pack 2: Official CEA Annex A Checklist)

const _scChecksSpec = [
  (
    'sc1',
    '1. Check original NRIC(s) of the tenants and occupiers for forgery and make copies.',
  ),
  (
    'sc2',
    '2. Check photograph(s) on NRIC(s) against the actual person(s) to confirm identity.',
  ),
  (
    'sc3',
    '3. Verify the validity of the NRIC(s) with ICA\'s database and keep copies of the ICA screen capture or acknowledgement slip.',
  ),
];

const _fgChecksSpec = [
  (
    'fg1',
    '1. Check original immigration pass/work pass/student pass or other passes and make copies.',
  ),
  (
    'fg2',
    '2. Cross check particulars in these passes with original passport(s) and check photograph(s) against the actual person(s) to confirm identity. Keep copies of the passport(s).',
  ),
  (
    'fg3',
    '3. Verify the validity of the passes with MOM\'s/ICA\'s database or via FileSG (for digital LTPs), and keep copies of the MOM/ICA/FileSG screen capture or acknowledgement slip.',
  ),
];

const _verificationPortals = [
  (
    'ICA NRIC / Long-Term Pass (LTP) Check',
    'Verify NRIC or physical ICA Long-Term Pass (LTP)',
    'https://eservices.ica.gov.sg/ipienquiry/',
  ),
  (
    'FileSG Digital LTP',
    'Verify digital ICA Student, Dependant or LTVP pass',
    'https://www.file.gov.sg/verify',
  ),
  (
    'MOM SGWorkPass',
    'Verify Employment Pass, S Pass or Work Permit',
    'https://www.mom.gov.sg/eservices/sgworkpass',
  ),
];

class CeaChecklistScreen extends StatefulWidget {
  const CeaChecklistScreen({
    super.key,
    required this.tenancyId,
    required this.defaults,
    required this.isHdb,
    this.initialChecklist,
    this.api,
    this.documentFile,
    this.pickEvidenceFile,
    this.pickEvidencePhoto,
    this.onOpenUrl,
  });

  final String tenancyId;
  final CeaPackDefaults defaults;
  final bool isHdb;
  final CeaRentalChecklist? initialChecklist;
  final Api? api;
  final DocumentFile? documentFile;
  final Future<XFile?> Function()? pickEvidenceFile;
  final Future<XFile?> Function()? pickEvidencePhoto;
  final Future<void> Function(Uri uri)? onOpenUrl;

  @override
  State<CeaChecklistScreen> createState() => _CeaChecklistScreenState();
}

class _CeaChecklistScreenState extends State<CeaChecklistScreen> {
  late final _api = widget.api ?? Api();
  late final _docs = widget.documentFile ?? DocumentFile();

  CeaRentalChecklist? _checklist;
  late bool _hasScSpr;
  late bool _hasForeigner;
  late Map<String, CeaCheckAnswer> _checks;
  late List<CeaChecklistOccupier> _occupiers;
  late List<CeaChecklistEvidence> _evidenceFiles;
  final Map<String, TextEditingController> _remarkControllers = {};
  bool _busy = false;
  bool _dirty = false;
  String? _error;

  bool get _isCompleted => _checklist?.status == 'COMPLETED';
  bool get _isEditable => _checklist == null || _checklist!.status == 'DRAFT';
  bool get _hasLegacyInvalidChecklistState {
    final c = _checklist;
    if (c == null) return false;
    if (c.occupiers.isEmpty) return true;
    if (!c.hasScSpr && !c.hasForeigner) return true;
    if (c.hasScSpr &&
        const ['sc1', 'sc2', 'sc3']
            .any((k) => (c.checks[k]?.checked ?? 'NA') != 'YES')) {
      return true;
    }
    if (c.hasForeigner &&
        const ['fg1', 'fg2', 'fg3']
            .any((k) => (c.checks[k]?.checked ?? 'NA') != 'YES')) {
      return true;
    }
    return false;
  }

  bool get _canRecall =>
      _checklist?.canRecall ??
      (_checklist?.status == 'AWAITING_SIGNATURE' &&
          (!(_checklist!.hasAnyAcknowledgement) ||
              _hasLegacyInvalidChecklistState));

  void _markDirty() {
    if (!_dirty && _isEditable) {
      setState(() => _dirty = true);
    }
  }

  void _setError(String message) {
    setState(() => _error = message);
    ScaffoldMessenger.maybeOf(context)
      ?..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(message)));
  }

  /// Non-destructive residency sync: enables the matching section when occupiers
  /// are added or updated, without silently clearing the other section's answers.
  void _recomputeResidencyFromOccupiers() {
    if (_occupiers.any((o) => o.residency == 'SC' || o.residency == 'SPR')) {
      _hasScSpr = true;
    }
    if (_occupiers.any((o) => o.residency == 'FOREIGNER')) {
      _hasForeigner = true;
    }
  }

  String? _declarationReadinessError() {
    if (_occupiers.isEmpty) {
      return 'Add at least one tenant or occupier before signing the declaration.';
    }
    if (!_hasScSpr && !_hasForeigner) {
      return 'Select Singapore Citizen / SPR or Foreigner checks before signing the declaration.';
    }
    if (_hasScSpr) {
      for (final (key, _) in _scChecksSpec) {
        if ((_checks[key]?.checked ?? 'NA') != 'YES') {
          return 'Complete all applicable Singapore Citizen / SPR checks (mark Yes) before signing.';
        }
      }
    }
    if (_hasForeigner) {
      for (final (key, _) in _fgChecksSpec) {
        if ((_checks[key]?.checked ?? 'NA') != 'YES') {
          return 'Complete all applicable Foreigner pass checks (mark Yes) before signing.';
        }
      }
    }
    return null;
  }

  Future<void> _confirmLeaveDirty() async {
    final choice = await showKiviloDrawer<String>(
      context: context,
      builder: (drawerContext) => KiviloDrawer(
        title: const Text('Unsaved checklist changes'),
        content: Text(
          'Save your Annex A checklist changes before leaving, or discard them?',
          style: Theme.of(drawerContext).textTheme.bodyMedium,
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(drawerContext).pop('discard'),
            child: const Text('Discard'),
          ),
          TextButton(
            onPressed: () => Navigator.of(drawerContext).pop('keep'),
            child: const Text('Keep editing'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(drawerContext).pop('save'),
            child: const Text('Save & leave'),
          ),
        ],
      ),
    );
    if (!mounted) return;
    if (choice == 'discard') {
      setState(() => _dirty = false);
      Navigator.of(context).pop();
    } else if (choice == 'save') {
      final savedOk = await _saveChecklist(showSnack: false);
      if (savedOk && mounted) {
        Navigator.of(context).pop();
      }
    }
  }

  @override
  void initState() {
    super.initState();
    final initial = widget.initialChecklist;
    _checklist = initial;
    _checks = Map<String, CeaCheckAnswer>.from(
      initial?.checks ?? CeaRentalChecklist.defaultChecks(),
    );
    _occupiers = List<CeaChecklistOccupier>.from(initial?.occupiers ?? const []);
    _hasScSpr = initial?.hasScSpr ?? false;
    _hasForeigner = initial?.hasForeigner ?? false;
    _evidenceFiles = List<CeaChecklistEvidence>.from(
      initial?.evidenceFiles ?? const [],
    );
    for (final key in const ['sc1', 'sc2', 'sc3', 'fg1', 'fg2', 'fg3']) {
      _remarkControllers[key] = TextEditingController(
        text: _checks[key]?.remarks ?? '',
      )..addListener(_markDirty);
    }
  }

  @override
  void dispose() {
    for (final c in _remarkControllers.values) {
      c.dispose();
    }
    super.dispose();
  }

  Map<String, dynamic> _buildSavePayload() => {
    'hasScSpr': _hasScSpr,
    'hasForeigner': _hasForeigner,
    'checks': {
      for (final key in const ['sc1', 'sc2', 'sc3', 'fg1', 'fg2', 'fg3'])
        key: {
          'checked': _checks[key]?.checked ?? 'NA',
          'remarks': _remarkControllers[key]?.text.trim() ?? '',
        },
    },
    'occupiers': [for (final occ in _occupiers) occ.toSaveJson()],
  };

  Future<bool> _saveChecklist({bool showSnack = true}) async {
    if (!_isEditable) return true;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final saved = await _api.saveCeaChecklist(
        widget.tenancyId,
        _buildSavePayload(),
      );
      if (!mounted) return false;
      setState(() {
        _checklist = saved;
        _occupiers = List<CeaChecklistOccupier>.from(saved.occupiers);
        _evidenceFiles = List<CeaChecklistEvidence>.from(saved.evidenceFiles);
        _dirty = false;
      });
      if (showSnack) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Annex A checklist saved.')),
        );
      }
      return true;
    } catch (error) {
      if (mounted) _setError(plainError(error));
      return false;
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _addOrEditOccupier({
    CeaChecklistOccupier? existing,
    int? index,
  }) async {
    if (!_isEditable || _busy) return;
    final suggestMainTenant =
        existing == null &&
        _occupiers.isEmpty &&
        widget.defaults.tenant.name.trim().isNotEmpty;
    final result = await showKiviloDrawer<CeaChecklistOccupier>(
      context: context,
      builder: (_) => _OccupierDrawer(
        existing: existing,
        suggestedName: suggestMainTenant
            ? widget.defaults.tenant.name.trim()
            : null,
        suggestedRole: suggestMainTenant ? 'MAIN_TENANT' : null,
      ),
    );
    if (result == null || !mounted) return;
    setState(() {
      if (index != null) {
        _occupiers[index] = result;
      } else {
        _occupiers.add(result);
      }
      _recomputeResidencyFromOccupiers();
      _dirty = true;
    });
  }

  Future<void> _openPortal(String rawUrl) async {
    final uri = Uri.parse(rawUrl);
    try {
      if (widget.onOpenUrl != null) {
        await widget.onOpenUrl!(uri);
      } else {
        await openWebUrl(
          uri,
          failureMessage: 'Could not open the official verification portal.',
        );
      }
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(plainError(error))));
      }
    }
  }

  Future<void> _uploadEvidence({required bool fromPhotos}) async {
    if (!_isEditable || _busy) return;
    setState(() => _error = null);
    try {
      final picked = fromPhotos
          ? await (widget.pickEvidencePhoto?.call() ??
                ImagePicker().pickImage(
                  source: ImageSource.gallery,
                  maxWidth: 2000,
                  maxHeight: 2000,
                  imageQuality: 85,
                ))
          : await (widget.pickEvidenceFile?.call() ??
                openFile(
                  acceptedTypeGroups: const [
                    XTypeGroup(
                      label: 'Verification proof',
                      extensions: ['pdf', 'jpg', 'jpeg', 'png', 'webp'],
                      uniformTypeIdentifiers: [
                        'com.adobe.pdf',
                        'public.jpeg',
                        'public.png',
                        'org.webmproject.webp',
                      ],
                    ),
                  ],
                ));
      if (picked == null || !mounted) return;
      final Uint8List bytes = await picked.readAsBytes();
      if (!mounted) return;
      final mimeType = sniffCeaEvidenceMime(bytes);
      if (mimeType == null) {
        _setError(
          'Unsupported file format. Please choose a PDF, JPEG, PNG or WebP image.',
        );
        return;
      }
      final fileName = normalizeCeaEvidenceFileName(picked.name, mimeType);
      final clientId = newCaptureId();

      setState(() => _busy = true);
      final target = await _api.ceaChecklistEvidenceUploadUrl(
        widget.tenancyId,
        {
          'clientId': clientId,
          'fileName': fileName,
          'mimeType': mimeType,
          'byteSize': bytes.length,
        },
      );
      await _api.uploadBytesToSignedUrl(target.signedUrl, bytes, mimeType);
      final updated = await _api.registerCeaChecklistEvidence(
        widget.tenancyId,
        {
          'clientId': clientId,
          'fileName': fileName,
          'mimeType': mimeType,
          'byteSize': bytes.length,
          'storagePath': target.storagePath,
        },
      );
      if (!mounted) return;
      setState(() {
        _checklist = updated;
        _evidenceFiles = List<CeaChecklistEvidence>.from(updated.evidenceFiles);
      });
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Uploaded $fileName.')),
      );
    } catch (error) {
      if (mounted) _setError(plainError(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _openEvidence(CeaChecklistEvidence item) async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      var downloadUrl = item.downloadUrl;
      if (downloadUrl == null || downloadUrl.isEmpty) {
        final fresh = await _api.ceaChecklist(widget.tenancyId);
        if (!mounted) return;
        if (fresh != null) {
          setState(() {
            _checklist = fresh;
            _evidenceFiles = List<CeaChecklistEvidence>.from(
              fresh.evidenceFiles,
            );
          });
          downloadUrl = fresh.evidenceFiles
              .where((e) => e.id == item.id)
              .firstOrNull
              ?.downloadUrl;
        }
      }
      if (!mounted) return;
      if (downloadUrl == null || downloadUrl.isEmpty) {
        _setError('Could not open this verification proof right now.');
        return;
      }
      await _docs.open(
        context,
        url: downloadUrl,
        fileName: item.fileName,
        mimeType: item.mimeType,
      );
    } catch (error) {
      if (mounted) _setError(plainError(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _deleteEvidence(CeaChecklistEvidence item) async {
    if (!_isEditable || _busy) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final updated = await _api.deleteCeaChecklistEvidence(
        widget.tenancyId,
        item.id,
      );
      if (!mounted) return;
      setState(() {
        _checklist = updated;
        _evidenceFiles = List<CeaChecklistEvidence>.from(updated.evidenceFiles);
      });
    } catch (error) {
      if (mounted) _setError(plainError(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _recallToDraft() async {
    if (!_canRecall || _busy) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final res = await _api.signCeaChecklist(widget.tenancyId, {
        'role': 'RECALL',
      });
      if (!mounted) return;
      setState(() {
        _checklist = res.checklist;
        _occupiers = List<CeaChecklistOccupier>.from(res.checklist.occupiers);
        _evidenceFiles = List<CeaChecklistEvidence>.from(
          res.checklist.evidenceFiles,
        );
      });
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Checklist returned to draft.')),
      );
    } catch (error) {
      if (mounted) _setError(plainError(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _signRole({
    required String role,
    required String signerName,
    required String title,
  }) async {
    if (_isCompleted || _busy) return;
    if (_isEditable) {
      final readinessError = _declarationReadinessError();
      if (readinessError != null) {
        _setError(readinessError);
        return;
      }
    }

    ({String name, String registrationNo, String estateAgent})? resDetails;
    var effectiveName = signerName;

    if (role == 'LANDLORD_RES' || role == 'TENANT_RES') {
      resDetails =
          await showKiviloDrawer<
            ({String name, String registrationNo, String estateAgent})
          >(
            context: context,
            builder: (_) =>
                _ResDeclarationDrawer(role: role, defaults: widget.defaults),
          );
      if (resDetails == null || !mounted) return;
      effectiveName = resDetails.name;
    } else if (role == 'LANDLORD' || role == 'MAIN_TENANT') {
      final confirmed = await showKiviloDrawer<bool>(
        context: context,
        builder: (_) => _AcknowledgementConfirmDrawer(
          role: role,
          partyName: signerName,
          isHdb: widget.isHdb,
        ),
      );
      if (confirmed != true || !mounted) return;
    }

    if (_isEditable) {
      final savedOk = await _saveChecklist(showSnack: false);
      if (!savedOk || !mounted) return;
    }

    final signed = await Navigator.of(context).push<bool>(
      MaterialPageRoute(
        builder: (_) => SignatureScreen.capture(
          name: effectiveName,
          role: role,
          customTitle: title,
          customPrompt:
              'Sign below for the official CEA Annex A Rental Due Diligence Checklist.',
          onSignatureCaptured: (imageData) async {
            final res = await _api.signCeaChecklist(widget.tenancyId, {
              'role': role,
              'imageData': imageData,
              if (resDetails != null) ...{
                'name': resDetails.name,
                'registrationNo': resDetails.registrationNo,
                'estateAgent': resDetails.estateAgent,
              } else ...{
                'name': effectiveName,
              },
            });
            if (mounted) setState(() => _checklist = res.checklist);
          },
        ),
      ),
    );
    if (signed == true && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Recorded signature for $effectiveName.')),
      );
    }
  }

  Future<void> _sendRemoteAcknowledgements() async {
    if (_isCompleted || _busy) return;
    if (_isEditable) {
      final readinessError = _declarationReadinessError();
      if (readinessError != null) {
        _setError(readinessError);
        return;
      }
      final savedOk = await _saveChecklist(showSnack: false);
      if (!savedOk || !mounted) return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final res = await _api.signCeaChecklist(widget.tenancyId, {
        'role': 'SEND',
      });
      if (!mounted) return;
      setState(() => _checklist = res.checklist);
      await showKiviloDrawer<void>(
        context: context,
        builder: (drawerContext) {
          final kivilo = drawerContext.kivilo;
          final text = Theme.of(drawerContext).textTheme;
          return KiviloDrawer(
            title: const Text('Acknowledgement links ready'),
            content: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (res.signingLinks.isEmpty)
                  const Text('Both landlord and main tenant have acknowledged.')
                else
                  for (var i = 0; i < res.signingLinks.length; i++) ...[
                    if (i > 0) const SizedBox(height: 12),
                    _TonalCard(
                      color: kivilo.surfaceRaised,
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          Text(res.signingLinks[i].name, style: text.titleSmall),
                          const SizedBox(height: 4),
                          Text(
                            res.signingLinks[i].emailed
                                ? 'Emailed to ${res.signingLinks[i].email}.'
                                : 'Share this link directly to record acknowledgement.',
                            style: text.bodySmall?.copyWith(
                              color: kivilo.inkSecondary,
                            ),
                          ),
                          const SizedBox(height: 10),
                          KiviloButtonRow(
                            spacing: 8,
                            children: [
                              FilledButton.tonalIcon(
                                style: _tonalButtonStyle(
                                  drawerContext,
                                  onCard: false,
                                ),
                                onPressed: () => SharePlus.instance.share(
                                  ShareParams(
                                    text:
                                        'Hi ${res.signingLinks[i].name}, please acknowledge the CEA Annex A Rental Checklist here: ${res.signingLinks[i].url}',
                                  ),
                                ),
                                icon: const Icon(
                                  Icons.share_outlined,
                                  size: 16,
                                ),
                                label: const Text(
                                  'Share link',
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                ),
                              ),
                              FilledButton.tonalIcon(
                                style: _tonalButtonStyle(
                                  drawerContext,
                                  onCard: false,
                                ),
                                onPressed: () => shareOnWhatsApp(
                                  'Hi ${res.signingLinks[i].name}, please acknowledge the CEA Annex A Rental Checklist here: ${res.signingLinks[i].url}',
                                ),
                                icon: const Icon(Icons.open_in_new, size: 16),
                                label: const Text(
                                  'WhatsApp',
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                ),
                              ),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ],
              ],
            ),
            actions: [
              FilledButton(
                onPressed: () => Navigator.of(drawerContext).pop(),
                child: const Text('Done'),
              ),
            ],
          );
        },
      );
    } catch (error) {
      if (mounted) _setError(plainError(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _openPdf({required bool share}) async {
    if (_busy) return;
    if (_checklist == null) {
      final savedOk = await _saveChecklist(showSnack: false);
      if (!savedOk || !mounted) return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final pdf = await _api.ceaChecklistPdfUrl(widget.tenancyId);
      if (!mounted) return;
      if (share) {
        final file = await _docs.download(
          pdf.url,
          fileName: pdf.filename,
          mimeType: 'application/pdf',
        );
        await SharePlus.instance.share(
          ShareParams(
            files: [XFile(file.path, mimeType: 'application/pdf')],
            text: 'Official CEA Annex A Rental Due Diligence Checklist',
          ),
        );
      } else {
        await _docs.open(
          context,
          url: pdf.url,
          fileName: pdf.filename,
          mimeType: 'application/pdf',
        );
      }
    } catch (error) {
      if (mounted) _setError(plainError(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final status = _checklist?.status ?? 'DRAFT';
    final (statusFill, statusInk) = _ceaStatusColors(kivilo, status);

    return PopScope<void>(
      canPop: !_dirty || _busy || !_isEditable,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop && _dirty && !_busy && _isEditable) {
          _confirmLeaveDirty();
        }
      },
      child: Scaffold(
        appBar: AppBar(title: const Text('Occupier & pass checklist')),
      bottomNavigationBar: _isEditable
          ? _BorderlessFooter(
              child: FilledButton(
                onPressed: _busy ? null : () => _saveChecklist(),
                child: Text(_busy ? 'Saving…' : 'Save checklist'),
              ),
            )
          : null,
      body: KiviloContent(
        maxWidth: 720,
        child: ListView(
          padding: kiviloScreenPadding,
          children: [
            _TonalCard(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              widget.defaults.propertyAddress,
                              style: text.titleMedium,
                            ),
                            const SizedBox(height: 4),
                            Text(
                              'CEA Annex A (Women\'s Charter 1961 & Immigration Act 1959)',
                              style: text.bodySmall?.copyWith(
                                color: kivilo.inkSecondary,
                              ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(width: 8),
                      _CeaPill(
                        label: _ceaStatusLabel(status),
                        fill: statusFill,
                        ink: statusInk,
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  KiviloButtonRow(
                    spacing: 8,
                    children: [
                      FilledButton.tonalIcon(
                        style: _tonalButtonStyle(context),
                        onPressed: _busy ? null : () => _openPdf(share: false),
                        icon: const Icon(Icons.description_outlined, size: 16),
                        label: const Text(
                          'View official Annex A PDF',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                      FilledButton.tonalIcon(
                        style: _tonalButtonStyle(context),
                        onPressed: _busy ? null : () => _openPdf(share: true),
                        icon: const Icon(Icons.share_outlined, size: 16),
                        label: const Text(
                          'Share PDF',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
            if (status == 'AWAITING_SIGNATURE') ...[
              const SizedBox(height: 12),
              KiviloNotice(
                tone: KiviloTone.info,
                child: Text(
                  _canRecall
                      ? 'This checklist is locked while awaiting acknowledgements. Recall to draft below if you need to edit occupiers, proofs or answers.'
                      : 'This checklist is locked because acknowledgement has started.',
                  style: text.bodySmall?.copyWith(color: kivilo.ink),
                ),
              ),
            ],

            // Occupier Roster
            const SizedBox(height: kiviloSectionGap),
            KiviloSectionHeading(
              title: 'Occupier roster',
              subtitle:
                  '${_occupiers.length} ${_occupiers.length == 1 ? 'person' : 'people'} recorded for this lease',
            ),
            const SizedBox(height: kiviloHeadingGap),
            for (var i = 0; i < _occupiers.length; i++) ...[
              _TonalCard(
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Icon(
                      Icons.person_outline,
                      size: 20,
                      color: kivilo.inkSecondary,
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(_occupiers[i].fullName, style: text.titleSmall),
                          const SizedBox(height: 2),
                          Text(
                            '${_occupierRoleLabel(_occupiers[i].role)}, ${_occupiers[i].residency}, ${_passTypeLabel(_occupiers[i].idOrPassType)}',
                            style: text.bodySmall?.copyWith(
                              color: kivilo.inkSecondary,
                            ),
                          ),
                          if (_occupiers[i].passExpiryDate != null) ...[
                            const SizedBox(height: 2),
                            Text(
                              'Pass expires: ${formatCeaIsoDisplayDate(_occupiers[i].passExpiryDate)}',
                              style: text.bodySmall?.copyWith(
                                color: kivilo.inkSecondary,
                                fontFeatures: const [
                                  FontFeature.tabularFigures(),
                                ],
                              ),
                            ),
                          ],
                          if (_verificationPortalLabel(
                            _occupiers[i].verificationPortal,
                          ).isNotEmpty) ...[
                            const SizedBox(height: 2),
                            Text(
                              'Verified via: ${_verificationPortalLabel(_occupiers[i].verificationPortal)}${_occupiers[i].verificationRef != null && _occupiers[i].verificationRef!.trim().isNotEmpty ? ' (${_occupiers[i].verificationRef!.trim()})' : ''}',
                              style: text.bodySmall?.copyWith(
                                color: kivilo.inkSecondary,
                              ),
                            ),
                          ],
                        ],
                      ),
                    ),
                    if (_isEditable) ...[
                      IconButton(
                        onPressed: _busy
                            ? null
                            : () => _addOrEditOccupier(
                                existing: _occupiers[i],
                                index: i,
                              ),
                        icon: const Icon(Icons.edit_outlined, size: 18),
                      ),
                      IconButton(
                        onPressed: _busy
                            ? null
                            : () => setState(() {
                                _occupiers.removeAt(i);
                                _recomputeResidencyFromOccupiers();
                                _dirty = true;
                              }),
                        icon: const Icon(Icons.delete_outline, size: 18),
                      ),
                    ],
                  ],
                ),
              ),
              const SizedBox(height: 8),
            ],
            if (_isEditable)
              FilledButton.tonalIcon(
                style: _tonalButtonStyle(context, onCard: false),
                onPressed: _busy ? null : () => _addOrEditOccupier(),
                icon: const Icon(Icons.add, size: 18),
                label: const Text('Add occupier'),
              ),

            // Official Verification Portals
            const SizedBox(height: kiviloSectionGap),
            const KiviloSectionHeading(
              title: 'Official verification portals',
              subtitle: 'Open ICA, FileSG or MOM directly and save the proof',
            ),
            const SizedBox(height: kiviloHeadingGap),
            _TonalCard(
              padding: EdgeInsets.zero,
              child: Column(
                children: [
                  for (var i = 0; i < _verificationPortals.length; i++) ...[
                    if (i > 0) Divider(height: 1, color: kivilo.hairline),
                    ListTile(
                      contentPadding: const EdgeInsets.symmetric(
                        horizontal: 16,
                        vertical: 4,
                      ),
                      title: Text(_verificationPortals[i].$1),
                      subtitle: Text(_verificationPortals[i].$2),
                      trailing: const Icon(Icons.open_in_new, size: 18),
                      onTap: () => _openPortal(_verificationPortals[i].$3),
                    ),
                  ],
                ],
              ),
            ),

            // Verification Proof Upload
            const SizedBox(height: kiviloSectionGap),
            KiviloSectionHeading(
              title: 'Verification proofs',
              subtitle:
                  '${_evidenceFiles.length} ${_evidenceFiles.length == 1 ? 'file' : 'files'} stored privately for 5-year CEA retention',
            ),
            const SizedBox(height: kiviloHeadingGap),
            for (final file in _evidenceFiles) ...[
              Material(
                color: kivilo.surface,
                borderRadius: BorderRadius.circular(18),
                clipBehavior: Clip.antiAlias,
                child: InkWell(
                  onTap: _busy ? null : () => _openEvidence(file),
                  child: Padding(
                    padding: const EdgeInsets.all(14),
                    child: Row(
                      children: [
                        Icon(
                          Icons.description_outlined,
                          size: 20,
                          color: kivilo.inkSecondary,
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                file.fileName,
                                style: text.titleSmall,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                              ),
                              Text(
                                _formatBytes(file.byteSize),
                                style: text.bodySmall?.copyWith(
                                  color: kivilo.inkSecondary,
                                  fontFeatures: const [
                                    FontFeature.tabularFigures(),
                                  ],
                                ),
                              ),
                            ],
                          ),
                        ),
                        if (_isEditable)
                          IconButton(
                            onPressed: _busy
                                ? null
                                : () => _deleteEvidence(file),
                            icon: const Icon(Icons.delete_outline, size: 18),
                          )
                        else
                          Icon(
                            Icons.open_in_new,
                            size: 18,
                            color: kivilo.inkSubtle,
                          ),
                      ],
                    ),
                  ),
                ),
              ),
              const SizedBox(height: 8),
            ],
            if (_isEditable)
              KiviloButtonRow(
                spacing: 8,
                children: [
                  FilledButton.tonalIcon(
                    style: _tonalButtonStyle(context, onCard: false),
                    onPressed: _busy
                        ? null
                        : () => _uploadEvidence(fromPhotos: false),
                    icon: const Icon(Icons.publish_outlined, size: 18),
                    label: const Text(
                      'Upload verification proof',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                  FilledButton.tonalIcon(
                    style: _tonalButtonStyle(context, onCard: false),
                    onPressed: _busy
                        ? null
                        : () => _uploadEvidence(fromPhotos: true),
                    icon: const Icon(
                      Icons.add_photo_alternate_outlined,
                      size: 18,
                    ),
                    label: const Text(
                      'Add screenshot',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                ],
              ),

            // 6 Statutory Annex A Checks
            const SizedBox(height: kiviloSectionGap),
            const KiviloSectionHeading(
              title: 'CEA Annex A checks',
              subtitle: 'Answer Yes, No or N/A for each applicable section',
            ),
            const SizedBox(height: kiviloHeadingGap),
            SwitchListTile.adaptive(
              contentPadding: EdgeInsets.zero,
              value: _hasScSpr,
              onChanged: !_isEditable || _busy
                  ? null
                  : (v) => setState(() {
                      _hasScSpr = v;
                      _dirty = true;
                    }),
              title: const Text('Singapore Citizen or SPR tenant / occupier'),
            ),
            if (_hasScSpr) ...[
              const SizedBox(height: 8),
              for (final (key, prompt) in _scChecksSpec) ...[
                _AnnexCheckCard(
                  prompt: prompt,
                  value: _checks[key]?.checked ?? 'NA',
                  remarksController: _remarkControllers[key]!,
                  enabled: _isEditable && !_busy,
                  onChanged: (next) => setState(() {
                    _checks[key] = CeaCheckAnswer(
                      checked: next,
                      remarks: _remarkControllers[key]!.text,
                    );
                    _dirty = true;
                  }),
                ),
                const SizedBox(height: 10),
              ],
            ],
            const SizedBox(height: 8),
            SwitchListTile.adaptive(
              contentPadding: EdgeInsets.zero,
              value: _hasForeigner,
              onChanged: !_isEditable || _busy
                  ? null
                  : (v) => setState(() {
                      _hasForeigner = v;
                      _dirty = true;
                    }),
              title: const Text('Foreigner tenant / occupier'),
            ),
            if (_hasForeigner) ...[
              const SizedBox(height: 8),
              for (final (key, prompt) in _fgChecksSpec) ...[
                _AnnexCheckCard(
                  prompt: prompt,
                  value: _checks[key]?.checked ?? 'NA',
                  remarksController: _remarkControllers[key]!,
                  enabled: _isEditable && !_busy,
                  onChanged: (next) => setState(() {
                    _checks[key] = CeaCheckAnswer(
                      checked: next,
                      remarks: _remarkControllers[key]!.text,
                    );
                    _dirty = true;
                  }),
                ),
                const SizedBox(height: 10),
              ],
            ],

            // Declaration & Acknowledgements
            const SizedBox(height: kiviloSectionGap),
            const KiviloSectionHeading(
              title: 'Declaration & acknowledgement',
              subtitle:
                  'Sign Salesperson (RES) declaration and record landlord & tenant acknowledgement',
            ),
            const SizedBox(height: kiviloHeadingGap),
            _TonalCard(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  _SignatureActionRow(
                    title: 'Landlord\'s Salesperson (RES) declaration',
                    signed: _checklist?.landlordResSignature != null,
                    busy: _busy || _isCompleted,
                    onSign: () => _signRole(
                      role: 'LANDLORD_RES',
                      signerName: widget.defaults.salesperson.name.isEmpty
                          ? 'Salesperson'
                          : widget.defaults.salesperson.name,
                      title: 'Sign Salesperson (RES) declaration',
                    ),
                  ),
                  const SizedBox(height: 8),
                  _SignatureActionRow(
                    title: 'Tenant\'s Salesperson (RES) declaration',
                    signed: _checklist?.tenantResSignature != null,
                    busy: _busy || _isCompleted,
                    onSign: () => _signRole(
                      role: 'TENANT_RES',
                      signerName: widget.defaults.salesperson.name.isEmpty
                          ? 'Salesperson'
                          : widget.defaults.salesperson.name,
                      title: 'Sign Salesperson (RES) declaration',
                    ),
                  ),
                  const SizedBox(height: 10),
                  Divider(height: 1, color: kivilo.hairline),
                  const SizedBox(height: 10),
                  _SignatureActionRow(
                    title: 'Landlord: ${widget.defaults.landlord.name}',
                    signed: _checklist?.landlordAcknowledgement != null,
                    busy: _busy || _isCompleted,
                    onSign: () => _signRole(
                      role: 'LANDLORD',
                      signerName: widget.defaults.landlord.name,
                      title: 'Landlord acknowledgement',
                    ),
                  ),
                  const SizedBox(height: 8),
                  _SignatureActionRow(
                    title: 'Main Tenant: ${widget.defaults.tenant.name}',
                    signed: _checklist?.tenantAcknowledgement != null,
                    busy: _busy || _isCompleted,
                    onSign: () => _signRole(
                      role: 'MAIN_TENANT',
                      signerName: widget.defaults.tenant.name,
                      title: 'Main Tenant acknowledgement',
                    ),
                  ),
                  if (!_isCompleted) ...[
                    const SizedBox(height: 12),
                    FilledButton.tonalIcon(
                      style: _tonalButtonStyle(context),
                      onPressed: _busy ? null : _sendRemoteAcknowledgements,
                      icon: const Icon(Icons.mail_outline, size: 18),
                      label: const Text('Send remote acknowledgement link'),
                    ),
                  ],
                  if (_canRecall) ...[
                    const SizedBox(height: 6),
                    TextButton(
                      style: kiviloTertiaryStyle(context),
                      onPressed: _busy ? null : _recallToDraft,
                      child: const Text('Recall to draft'),
                    ),
                  ],
                ],
              ),
            ),
            if (_error != null) ...[
              const SizedBox(height: 16),
              KiviloNotice(tone: KiviloTone.error, child: Text(_error!)),
            ],
          ],
        ),
      ),
      ),
    );
  }
}

class _AnnexCheckCard extends StatelessWidget {
  const _AnnexCheckCard({
    required this.prompt,
    required this.value,
    required this.remarksController,
    required this.enabled,
    required this.onChanged,
  });

  final String prompt;
  final String value;
  final TextEditingController remarksController;
  final bool enabled;
  final ValueChanged<String> onChanged;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return _TonalCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(prompt, style: text.bodyMedium),
          const SizedBox(height: 12),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              for (final (code, label) in const [
                ('YES', 'Yes'),
                ('NO', 'No'),
                ('NA', 'N/A'),
              ])
                ChoiceChip(
                  label: Text(label),
                  selected: value == code,
                  onSelected: enabled ? (_) => onChanged(code) : null,
                ),
            ],
          ),
          const SizedBox(height: 10),
          TextField(
            controller: remarksController,
            enabled: enabled,
            decoration: const InputDecoration(
              labelText: 'Remarks (optional)',
              isDense: true,
            ),
          ),
        ],
      ),
    );
  }
}

String _occupierRoleLabel(String role) => switch (role) {
  'MAIN_TENANT' => 'Main Tenant',
  'CO_TENANT' => 'Co-Tenant',
  _ => 'Occupier',
};

String _passTypeLabel(String type) => switch (type) {
  'NRIC' => 'NRIC',
  'EMPLOYMENT_PASS' => 'Employment Pass',
  'S_PASS' => 'S Pass',
  'WORK_PERMIT' => 'Work Permit',
  'DEPENDANT_PASS' => 'Dependant\'s Pass',
  'STUDENT_PASS' => 'Student\'s Pass',
  'LTVP' => 'LTVP',
  'IMMIGRATION_EXEMPTION' => 'Exemption',
  _ => 'Other pass',
};

class _ResDeclarationDrawer extends StatefulWidget {
  const _ResDeclarationDrawer({required this.role, required this.defaults});

  final String role;
  final CeaPackDefaults defaults;

  @override
  State<_ResDeclarationDrawer> createState() => _ResDeclarationDrawerState();
}

class _ResDeclarationDrawerState extends State<_ResDeclarationDrawer> {
  late final _name = TextEditingController(
    text: widget.defaults.salesperson.name,
  );
  late final _regNo = TextEditingController(
    text: widget.defaults.salesperson.registrationNo,
  );
  late final _estateAgent = TextEditingController(
    text: widget.defaults.estateAgent.name,
  );
  String? _error;

  @override
  void dispose() {
    _name.dispose();
    _regNo.dispose();
    _estateAgent.dispose();
    super.dispose();
  }

  void _continue() {
    final name = _name.text.trim();
    final regNo = _regNo.text.trim();
    final estateAgent = _estateAgent.text.trim();
    if (name.isEmpty) {
      setState(() => _error = 'Enter salesperson full name.');
      return;
    }
    if (regNo.isEmpty) {
      setState(() => _error = 'Enter CEA Registration No.');
      return;
    }
    if (estateAgent.isEmpty) {
      setState(() => _error = 'Enter Estate Agent name.');
      return;
    }
    Navigator.of(context).pop((
      name: name,
      registrationNo: regNo,
      estateAgent: estateAgent,
    ));
  }

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    return KiviloDrawer(
      title: Text(
        widget.role == 'LANDLORD_RES'
            ? 'Landlord salesperson declaration'
            : 'Tenant salesperson declaration',
      ),
      content: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _TonalCard(
            color: kivilo.surfaceRaised,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'DECLARATION',
                  style: text.labelMedium?.copyWith(
                    color: kivilo.inkSecondary,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 6),
                Text(_annexADeclarationText, style: text.bodySmall),
              ],
            ),
          ),
          const SizedBox(height: 14),
          TextField(
            controller: _name,
            textCapitalization: TextCapitalization.words,
            onChanged: (_) {
              if (_error != null) setState(() => _error = null);
            },
            decoration: const InputDecoration(
              labelText: 'Salesperson full name',
            ),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _regNo,
            textCapitalization: TextCapitalization.characters,
            onChanged: (_) {
              if (_error != null) setState(() => _error = null);
            },
            decoration: const InputDecoration(
              labelText: 'CEA Registration No.',
              hintText: 'For example, R012345A',
            ),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _estateAgent,
            textCapitalization: TextCapitalization.words,
            onChanged: (_) {
              if (_error != null) setState(() => _error = null);
            },
            decoration: const InputDecoration(labelText: 'Estate Agent name'),
          ),
          if (_error != null) ...[
            const SizedBox(height: 10),
            KiviloNotice(tone: KiviloTone.error, child: Text(_error!)),
          ],
        ],
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: const Text('Cancel'),
        ),
        FilledButton(onPressed: _continue, child: const Text('Continue to sign')),
      ],
    );
  }
}

class _AcknowledgementConfirmDrawer extends StatelessWidget {
  const _AcknowledgementConfirmDrawer({
    required this.role,
    required this.partyName,
    required this.isHdb,
  });

  final String role;
  final String partyName;
  final bool isHdb;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final roleLabel = role == 'LANDLORD' ? 'Landlord' : 'Main Tenant';
    final statement = isHdb
        ? '$_annexAAcknowledgementBaseText $_annexAAcknowledgementHdbSentence'
        : _annexAAcknowledgementBaseText;

    return KiviloDrawer(
      title: Text('$roleLabel acknowledgement'),
      content: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            'Show this statement to $partyName before collecting their signature.',
            style: text.bodySmall?.copyWith(color: kivilo.inkSecondary),
          ),
          const SizedBox(height: 12),
          _TonalCard(
            color: kivilo.surfaceRaised,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'ACKNOWLEDGEMENT',
                  style: text.labelMedium?.copyWith(
                    color: kivilo.inkSecondary,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 6),
                Text(statement, style: text.bodySmall),
              ],
            ),
          ),
        ],
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(false),
          child: const Text('Cancel'),
        ),
        FilledButton(
          onPressed: () => Navigator.of(context).pop(true),
          child: const Text('Continue to sign'),
        ),
      ],
    );
  }
}

class _OccupierDrawer extends StatefulWidget {
  const _OccupierDrawer({
    this.existing,
    this.suggestedName,
    this.suggestedRole,
  });

  final CeaChecklistOccupier? existing;
  final String? suggestedName;
  final String? suggestedRole;

  @override
  State<_OccupierDrawer> createState() => _OccupierDrawerState();
}

class _OccupierDrawerState extends State<_OccupierDrawer> {
  late final _name = TextEditingController(
    text: widget.existing?.fullName ?? widget.suggestedName ?? '',
  );
  late final _idNumber = TextEditingController(
    text: widget.existing?.idNumberPlain ?? '',
  );
  late final _verificationRef = TextEditingController(
    text: widget.existing?.verificationRef ?? '',
  );
  late String _role =
      widget.existing?.role ?? widget.suggestedRole ?? 'OCCUPIER';
  late String _residency = widget.existing?.residency ?? 'FOREIGNER';
  late String _passType = widget.existing?.idOrPassType ?? 'EMPLOYMENT_PASS';
  DateTime? _passExpiry;
  DateTime? _passportExpiry;
  late bool _isDigitalLtp = widget.existing?.isDigitalLtp ?? false;
  late String _verificationPortal =
      widget.existing?.verificationPortal ??
      (_residency == 'SC' || _residency == 'SPR'
          ? 'ICA_NRIC'
          : (_isDigitalLtp ? 'FILESG_DIGITAL_LTP' : 'MOM_SGWORKPASS'));
  late bool _faceToFace = widget.existing?.faceToFaceVerified ?? false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _passExpiry = parseCeaIsoDate(widget.existing?.passExpiryDate);
    _passportExpiry = parseCeaIsoDate(widget.existing?.passportExpiryDate);
  }

  @override
  void dispose() {
    _name.dispose();
    _idNumber.dispose();
    _verificationRef.dispose();
    super.dispose();
  }

  Future<void> _pickDateField({
    required DateTime? current,
    required ValueChanged<DateTime> onPicked,
  }) async {
    final firstDate = DateTime(2015, 1, 1);
    final lastDate = DateTime(2050, 12, 31);
    final now = DateTime.now();
    final candidate = current != null
        ? DateTime(current.year, current.month, current.day)
        : DateTime(now.year + 1, now.month, now.day);
    final initialDate = candidate.isBefore(firstDate)
        ? firstDate
        : candidate.isAfter(lastDate)
        ? lastDate
        : candidate;
    final picked = await showDatePicker(
      context: context,
      initialDate: initialDate,
      firstDate: firstDate,
      lastDate: lastDate,
    );
    if (picked != null && mounted) {
      setState(
        () => onPicked(DateTime.utc(picked.year, picked.month, picked.day)),
      );
    }
  }

  void _save() {
    final name = _name.text.trim();
    if (name.isEmpty) {
      setState(() => _error = 'Enter the occupier full name');
      return;
    }
    final idTrimmed = _idNumber.text.trim();
    if (idTrimmed.isNotEmpty && idTrimmed.length < 4) {
      setState(
        () => _error =
            'ID or pass number must be at least 4 characters (or leave blank)',
      );
      return;
    }
    final isForeigner = _residency == 'FOREIGNER';
    final refTrimmed = _verificationRef.text.trim();
    Navigator.of(context).pop(
      CeaChecklistOccupier(
        id: widget.existing?.id ?? '',
        fullName: name,
        role: _role,
        residency: _residency,
        idOrPassType: isForeigner ? _passType : 'NRIC',
        idNumberLast4: widget.existing?.idNumberLast4,
        idNumberMasked: widget.existing?.idNumberMasked,
        idNumberPlain: idTrimmed.isEmpty ? null : idTrimmed,
        isDigitalLtp: isForeigner ? _isDigitalLtp : false,
        passExpiryDate: isForeigner && _passExpiry != null
            ? formatCeaIsoDate(_passExpiry!)
            : null,
        passportExpiryDate: isForeigner && _passportExpiry != null
            ? formatCeaIsoDate(_passportExpiry!)
            : null,
        faceToFaceVerified: _faceToFace,
        verifiedAt: widget.existing?.verifiedAt,
        verificationPortal: _verificationPortal.isEmpty
            ? null
            : _verificationPortal,
        verificationRef: refTrimmed.isEmpty ? null : refTrimmed,
        remarks: widget.existing?.remarks,
      ),
    );
  }

  @override
  Widget build(BuildContext context) => KiviloDrawer(
    title: Text(widget.existing == null ? 'Add occupier' : 'Edit occupier'),
    content: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        TextField(
          controller: _name,
          textCapitalization: TextCapitalization.words,
          decoration: const InputDecoration(labelText: 'Full name'),
        ),
        const SizedBox(height: 12),
        KiviloSelectField<String>(
          label: 'Role',
          value: _role,
          options: const [
            KiviloSelectOption(value: 'MAIN_TENANT', label: 'Main Tenant'),
            KiviloSelectOption(value: 'CO_TENANT', label: 'Co-Tenant'),
            KiviloSelectOption(value: 'OCCUPIER', label: 'Occupier'),
          ],
          onChanged: (v) => setState(() => _role = v),
        ),
        const SizedBox(height: 12),
        KiviloSegmentedControl<String>(
          value: _residency,
          options: const [
            KiviloSegmentOption(value: 'SC', label: 'SC'),
            KiviloSegmentOption(value: 'SPR', label: 'SPR'),
            KiviloSegmentOption(value: 'FOREIGNER', label: 'Foreigner'),
          ],
          onChanged: (v) {
            if (v == null) return;
            setState(() {
              _residency = v;
              if (v == 'SC' || v == 'SPR') {
                _passType = 'NRIC';
                _isDigitalLtp = false;
                _passExpiry = null;
                _passportExpiry = null;
                _verificationPortal = 'ICA_NRIC';
              } else {
                if (_passType == 'NRIC') {
                  _passType = 'EMPLOYMENT_PASS';
                }
                if (_verificationPortal == 'ICA_NRIC' ||
                    _verificationPortal.isEmpty) {
                  _verificationPortal = _isDigitalLtp
                      ? 'FILESG_DIGITAL_LTP'
                      : 'MOM_SGWORKPASS';
                }
              }
            });
          },
        ),
        const SizedBox(height: 12),
        KiviloSelectField<String>(
          label: 'ID or pass type',
          value: _passType,
          options: const [
            KiviloSelectOption(value: 'NRIC', label: 'NRIC'),
            KiviloSelectOption(
              value: 'EMPLOYMENT_PASS',
              label: 'Employment Pass',
            ),
            KiviloSelectOption(value: 'S_PASS', label: 'S Pass'),
            KiviloSelectOption(value: 'WORK_PERMIT', label: 'Work Permit'),
            KiviloSelectOption(
              value: 'DEPENDANT_PASS',
              label: 'Dependant\'s Pass',
            ),
            KiviloSelectOption(value: 'STUDENT_PASS', label: 'Student\'s Pass'),
            KiviloSelectOption(value: 'LTVP', label: 'Long-Term Visit Pass'),
            KiviloSelectOption(
              value: 'IMMIGRATION_EXEMPTION',
              label: 'Immigration Exemption',
            ),
            KiviloSelectOption(value: 'OTHER', label: 'Other pass'),
          ],
          onChanged: (v) => setState(() => _passType = v),
        ),
        const SizedBox(height: 12),
        TextField(
          controller: _idNumber,
          textCapitalization: TextCapitalization.characters,
          decoration: InputDecoration(
            labelText: 'NRIC, FIN or Pass no (optional)',
            hintText: widget.existing?.idNumberMasked != null
                ? 'On file (${widget.existing!.idNumberMasked})'
                : null,
          ),
        ),
        const SizedBox(height: 12),
        KiviloSelectField<String>(
          label: 'Verification portal',
          value: _verificationPortal,
          options: const [
            KiviloSelectOption(value: 'ICA_NRIC', label: 'ICA (NRIC)'),
            KiviloSelectOption(
              value: 'ICA_PHYSICAL_LTP',
              label: 'ICA (Physical LTP)',
            ),
            KiviloSelectOption(
              value: 'FILESG_DIGITAL_LTP',
              label: 'FileSG (Digital LTP)',
            ),
            KiviloSelectOption(
              value: 'MOM_SGWORKPASS',
              label: 'MOM SGWorkPass',
            ),
          ],
          onChanged: (v) => setState(() => _verificationPortal = v),
        ),
        const SizedBox(height: 12),
        TextField(
          controller: _verificationRef,
          maxLength: 120,
          decoration: const InputDecoration(
            labelText: 'Verification reference (optional)',
            hintText: 'For example, ICA acknowledgement ref',
            counterText: '',
          ),
        ),
        if (_residency == 'FOREIGNER') ...[
          const SizedBox(height: 12),
          _DateTile(
            label: 'Pass expiry date (optional)',
            value: _passExpiry == null
                ? 'Not set'
                : formatCeaDisplayDate(_passExpiry!),
            enabled: true,
            onTap: () => _pickDateField(
              current: _passExpiry,
              onPicked: (d) => _passExpiry = d,
            ),
          ),
          const SizedBox(height: 10),
          _DateTile(
            label: 'Passport expiry date (optional)',
            value: _passportExpiry == null
                ? 'Not set'
                : formatCeaDisplayDate(_passportExpiry!),
            enabled: true,
            onTap: () => _pickDateField(
              current: _passportExpiry,
              onPicked: (d) => _passportExpiry = d,
            ),
          ),
          const SizedBox(height: 6),
          SwitchListTile.adaptive(
            contentPadding: EdgeInsets.zero,
            value: _isDigitalLtp,
            onChanged: (v) => setState(() {
              _isDigitalLtp = v;
              if (v) {
                _verificationPortal = 'FILESG_DIGITAL_LTP';
              }
            }),
            title: const Text('Digital Long-Term Pass (LTP) via FileSG'),
          ),
        ],
        SwitchListTile.adaptive(
          contentPadding: EdgeInsets.zero,
          value: _faceToFace,
          onChanged: (v) => setState(() => _faceToFace = v),
          title: const Text('Original document verified face-to-face'),
        ),
        if (_error != null) ...[
          const SizedBox(height: 8),
          KiviloNotice(tone: KiviloTone.error, child: Text(_error!)),
        ],
      ],
    ),
    actions: [
      TextButton(
        onPressed: () => Navigator.of(context).pop(),
        child: const Text('Cancel'),
      ),
      FilledButton(onPressed: _save, child: const Text('Save')),
    ],
  );
}

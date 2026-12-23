import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../models/listing.dart';
import '../services/api.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_format.dart';
import '../ui/kivilo_icons.dart';
import '../ui/kivilo_theme.dart';
import 'listing_blast_sections.dart';

/// Preserves unsaved inline identity and permission edits across the
/// Before you publish -> Edit listing -> Before you publish round-trip.
class BeforePublishDraft {
  const BeforePublishDraft({
    required this.listingType,
    this.agentName,
    this.agentCea,
    this.whatsappNumber,
    this.agencyName,
    this.agencyLicence,
    this.agencyPhone,
    this.agencyAddress,
    this.baselineAgentName,
    this.baselineAgentCea,
    this.baselineWhatsappNumber,
    this.baselineAgencyName,
    this.baselineAgencyLicence,
    this.baselineAgencyPhone,
    this.baselineAgencyAddress,
    this.confirmedExternalAuthority = false,
  });

  final String listingType;
  final String? agentName;
  final String? agentCea;
  final String? whatsappNumber;
  final String? agencyName;
  final String? agencyLicence;
  final String? agencyPhone;
  final String? agencyAddress;
  final String? baselineAgentName;
  final String? baselineAgentCea;
  final String? baselineWhatsappNumber;
  final String? baselineAgencyName;
  final String? baselineAgencyLicence;
  final String? baselineAgencyPhone;
  final String? baselineAgencyAddress;
  final bool confirmedExternalAuthority;
}

/// Result returned by [showBeforeYouPublishDrawer].
sealed class BeforePublishResult {
  const BeforePublishResult();
}

final class BeforePublishPublished extends BeforePublishResult {
  const BeforePublishPublished(this.workspace);
  final PropertyListingWorkspace workspace;
}

final class BeforePublishEditDetails extends BeforePublishResult {
  const BeforePublishEditDetails(this.draft);
  final BeforePublishDraft draft;
}

/// Recipient choice from [showWhatsappRecipientDrawer].
enum WhatsappRecipient { prospect, cobrokeAgent, landlord }

String missingIdentityFieldLabel(String field, {required String country}) =>
    switch (field) {
      'agentName' => 'Agent name',
      'agentCea' =>
        country == 'MY' ? 'REN, REA or PEA number' : 'CEA registration',
      'agencyName' => country == 'MY' ? 'Firm name' : 'Agency name',
      'agencyLicence' =>
        country == 'MY' ? 'Firm registration number' : 'Agency licence',
      'whatsappNumber' => 'WhatsApp / contact number',
      'agencyPhone' => 'Firm office phone',
      'agencyAddress' => 'Firm office address',
      _ => field,
    };

String ownerPermissionLabel(String? source) => switch (source) {
  'FORM_3' => 'Form 3 signed',
  'FORM_7' => 'Form 7 signed',
  'EXTERNAL_SIGNED' => "Owner's permission confirmed",
  _ => "Owner's permission needed",
};

// =============================================================================
// 1. EditListingDetailsDrawer
// =============================================================================

Future<PropertyListingWorkspace?> showEditListingDetailsDrawer({
  required BuildContext context,
  required Api api,
  required PropertyListingWorkspace workspace,
  required ValueChanged<Object> onError,
  VoidCallback? onUpgrade,
  bool continueToPublish = false,
}) => showKiviloDrawer<PropertyListingWorkspace>(
  context: context,
  builder: (_) => _EditListingDetailsDrawer(
    api: api,
    workspace: workspace,
    onError: onError,
    onUpgrade: onUpgrade,
    continueToPublish: continueToPublish,
  ),
);

class _EditListingDetailsDrawer extends StatefulWidget {
  const _EditListingDetailsDrawer({
    required this.api,
    required this.workspace,
    required this.onError,
    this.onUpgrade,
    this.continueToPublish = false,
  });

  final Api api;
  final PropertyListingWorkspace workspace;
  final ValueChanged<Object> onError;
  final VoidCallback? onUpgrade;
  final bool continueToPublish;

  @override
  State<_EditListingDetailsDrawer> createState() =>
      _EditListingDetailsDrawerState();
}

class _EditListingDetailsDrawerState extends State<_EditListingDetailsDrawer> {
  late final TextEditingController _title = TextEditingController(
    text: widget.workspace.listing.title,
  );
  late final TextEditingController _price = TextEditingController(
    text: widget.workspace.listing.askingPrice?.toString() ?? '',
  );
  late final TextEditingController _beds = TextEditingController(
    text: widget.workspace.listing.bedrooms?.toString() ?? '',
  );
  late final TextEditingController _baths = TextEditingController(
    text: widget.workspace.listing.bathrooms?.toString() ?? '',
  );
  late final TextEditingController _sqft = TextEditingController(
    text: widget.workspace.listing.areaSqft?.toString() ?? '',
  );
  late final TextEditingController _whatsapp = TextEditingController(
    text: widget.workspace.listing.whatsappNumber ?? '',
  );
  late final TextEditingController _description = TextEditingController(
    text: widget.workspace.listing.description ?? '',
  );
  late final TextEditingController _agentName = TextEditingController(
    text: widget.workspace.listing.agentName ?? '',
  );
  late final TextEditingController _agentCea = TextEditingController(
    text: widget.workspace.listing.agentCea ?? '',
  );
  late final TextEditingController _agencyName = TextEditingController(
    text: widget.workspace.listing.agencyName ?? '',
  );
  late final TextEditingController _agencyLicence = TextEditingController(
    text: widget.workspace.listing.agencyLicence ?? '',
  );
  late final TextEditingController _agencyPhone = TextEditingController(
    text: widget.workspace.listing.agencyPhone ?? '',
  );
  late final TextEditingController _agencyAddress = TextEditingController(
    text: widget.workspace.listing.agencyAddress ?? '',
  );

  late String _listingType = widget.workspace.listing.listingType;
  late String? _furnishing = widget.workspace.listing.furnishing;
  late String? _floorLevel = widget.workspace.listing.floorLevel;
  late String? _availableFrom = widget.workspace.listing.availableFrom;
  late bool _hideUnitNumber = widget.workspace.listing.hideUnitNumber;
  late bool _allowStagedOnPortals =
      widget.workspace.listing.allowStagedOnPortals;
  late bool _identityExpanded = !_hasCompleteIdentityInitially();

  bool _saving = false;
  bool _generating = false;
  bool _quotaHit = false;
  String? _priceError;
  String? _bedsError;
  String? _bathsError;
  String? _sqftError;
  String? _notice;
  String? _warningNotice;

  bool _hasCompleteIdentityInitially() {
    final l = widget.workspace.listing;
    final baseOk =
        (l.agentName ?? '').trim().isNotEmpty &&
        (l.agentCea ?? '').trim().isNotEmpty &&
        (l.whatsappNumber ?? '').trim().isNotEmpty &&
        (l.agencyName ?? '').trim().isNotEmpty &&
        (l.agencyLicence ?? '').trim().isNotEmpty;
    if (!baseOk) return false;
    if (widget.workspace.country == 'MY' &&
        (l.agencyPhone ?? '').trim().isEmpty) {
      return false;
    }
    return true;
  }

  @override
  void dispose() {
    _title.dispose();
    _price.dispose();
    _beds.dispose();
    _baths.dispose();
    _sqft.dispose();
    _whatsapp.dispose();
    _description.dispose();
    _agentName.dispose();
    _agentCea.dispose();
    _agencyName.dispose();
    _agencyLicence.dispose();
    _agencyPhone.dispose();
    _agencyAddress.dispose();
    super.dispose();
  }

  ({int? value, String? error}) _parseOptionalInt(
    String raw, {
    required int min,
    int? max,
    String? minError,
  }) {
    final trimmed = raw.trim();
    if (trimmed.isEmpty) return (value: null, error: null);
    var cleaned = trimmed.replaceAll(RegExp(r'[\s,]'), '');
    cleaned = cleaned.replaceFirst(
      RegExp(r'^(?:s\$|rm|\$)', caseSensitive: false),
      '',
    );
    final parsed = int.tryParse(cleaned);
    if (parsed == null) return (value: null, error: 'Enter a whole number');
    if (parsed < min) {
      return (value: null, error: minError ?? 'Enter $min or more');
    }
    if (max != null && parsed > max) {
      return (value: null, error: 'Max $max');
    }
    return (value: parsed, error: null);
  }

  Future<void> _pickAvailableFrom() async {
    final first = DateTime(2020);
    final last = DateTime(2035, 12, 31);
    final now = DateTime.now();
    final parsed = DateTime.tryParse(_availableFrom ?? '');
    var initial = parsed ?? DateTime(now.year, now.month, now.day);
    if (initial.isBefore(first)) initial = first;
    if (initial.isAfter(last)) initial = last;
    final picked = await showDatePicker(
      context: context,
      initialDate: initial,
      firstDate: first,
      lastDate: last,
    );
    if (picked == null || !mounted) return;
    final y = picked.year.toString().padLeft(4, '0');
    final m = picked.month.toString().padLeft(2, '0');
    final d = picked.day.toString().padLeft(2, '0');
    setState(() => _availableFrom = '$y-$m-$d');
  }

  Future<void> _generateCopy() async {
    if (_generating || _saving) return;
    final priceParsed = _parseOptionalInt(
      _price.text,
      min: 1,
      max: 500000000,
      minError: 'Enter at least 1',
    );
    final bedsParsed = _parseOptionalInt(_beds.text, min: 0, max: 20);
    final bathsParsed = _parseOptionalInt(_baths.text, min: 0, max: 20);
    final sqftParsed = _parseOptionalInt(
      _sqft.text,
      min: 100,
      max: 100000,
      minError: 'Minimum 100 sqft',
    );
    if (priceParsed.error != null ||
        bedsParsed.error != null ||
        bathsParsed.error != null ||
        sqftParsed.error != null) {
      setState(() {
        _priceError = priceParsed.error;
        _bedsError = bedsParsed.error;
        _bathsError = bathsParsed.error;
        _sqftError = sqftParsed.error;
      });
      return;
    }
    setState(() {
      _generating = true;
      _quotaHit = false;
      _notice = null;
      _warningNotice = null;
    });
    try {
      final rawHighlights = _description.text.trim();
      final clipped = rawHighlights.length > 4000
          ? rawHighlights.substring(0, 4000)
          : rawHighlights;
      final result = await widget.api.generateListingCopy(
        widget.workspace.propertyId,
        {
          'listingType': _listingType,
          'askingPrice': priceParsed.value,
          'bedrooms': bedsParsed.value,
          'bathrooms': bathsParsed.value,
          'areaSqft': sqftParsed.value,
          'furnishing': _furnishing,
          'highlights': clipped.isEmpty ? null : clipped,
        },
      );
      if (!mounted) return;
      if (result.headline.isNotEmpty) _title.text = result.headline;
      if (result.description.isNotEmpty) _description.text = result.description;
      setState(() {
        _warningNotice = !result.verified ? result.verificationNote : null;
        _notice = result.verified
            ? (widget.workspace.country == 'MY'
                  ? 'Nearby transit and landmarks filled. Review the rent, size, and property details before saving.'
                  : 'Nearby MRT stations and schools checked against available official data. Review the rent, size, and property details before saving.')
            : 'Drafted description from your property details. Review before saving.';
      });
    } catch (error) {
      if (mounted) {
        if (isQuotaUpgradeError(error)) {
          setState(() {
            _quotaHit = true;
            _warningNotice =
                'You have used today\'s free description drafts. Your edits are still here so you can write your own description or upgrade to Pro.';
          });
        }
        widget.onError(error);
      }
    } finally {
      if (mounted) setState(() => _generating = false);
    }
  }

  Future<void> _save() async {
    if (_saving) return;
    final priceParsed = _parseOptionalInt(
      _price.text,
      min: 1,
      max: 500000000,
      minError: 'Enter at least 1',
    );
    final bedsParsed = _parseOptionalInt(_beds.text, min: 0, max: 20);
    final bathsParsed = _parseOptionalInt(_baths.text, min: 0, max: 20);
    final sqftParsed = _parseOptionalInt(
      _sqft.text,
      min: 100,
      max: 100000,
      minError: 'Minimum 100 sqft',
    );
    if (priceParsed.error != null ||
        bedsParsed.error != null ||
        bathsParsed.error != null ||
        sqftParsed.error != null) {
      setState(() {
        _priceError = priceParsed.error;
        _bedsError = bedsParsed.error;
        _bathsError = bathsParsed.error;
        _sqftError = sqftParsed.error;
      });
      return;
    }

    setState(() {
      _saving = true;
      _priceError = null;
      _bedsError = null;
      _bathsError = null;
      _sqftError = null;
    });
    try {
      String? opt(TextEditingController c) {
        final v = c.text.trim();
        return v.isEmpty ? null : v;
      }

      final saved = await widget.api.savePropertyListing(
        widget.workspace.propertyId,
        {
          'published': widget.workspace.listing.isClosed
              ? false
              : widget.workspace.listing.published,
          'listingType': _listingType,
          'title': _title.text.trim().isEmpty
              ? widget.workspace.displayAddress
              : _title.text.trim(),
          'askingPrice': priceParsed.value,
          'bedrooms': bedsParsed.value,
          'bathrooms': bathsParsed.value,
          'areaSqft': sqftParsed.value,
          'furnishing': _furnishing,
          'floorLevel': _floorLevel,
          'hideUnitNumber': _hideUnitNumber,
          'availableFrom': _availableFrom,
          'description': opt(_description),
          'whatsappNumber': opt(_whatsapp),
          'agentName': opt(_agentName),
          'agentCea': opt(_agentCea),
          'agencyName': opt(_agencyName),
          'agencyLicence': opt(_agencyLicence),
          'agencyPhone': opt(_agencyPhone),
          'agencyAddress': opt(_agencyAddress),
          'allowStagedOnPortals': _allowStagedOnPortals,
        },
      );
      if (!mounted) return;
      Navigator.of(context).pop(saved);
    } catch (error) {
      if (mounted) widget.onError(error);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  String get _agentSummary {
    final parts = [
      if (_agentName.text.trim().isNotEmpty) _agentName.text.trim(),
      if (_agentCea.text.trim().isNotEmpty) _agentCea.text.trim(),
    ];
    return parts.isEmpty ? 'Not set' : parts.join(', ');
  }

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final dark = Theme.of(context).brightness == Brightness.dark;
    final text = Theme.of(context).textTheme;
    final data = widget.workspace;
    final isMy = data.country == 'MY';
    final reduceMotion = MediaQuery.disableAnimationsOf(context);
    final largeText = MediaQuery.textScalerOf(context).scale(1) >= 1.3;

    final bedsField = TextField(
      controller: _beds,
      keyboardType: TextInputType.number,
      onChanged: (_) {
        if (_bedsError != null) setState(() => _bedsError = null);
      },
      decoration: InputDecoration(
        labelText: 'Beds',
        errorText: _bedsError,
        errorMaxLines: 2,
      ),
    );
    final bathsField = TextField(
      controller: _baths,
      keyboardType: TextInputType.number,
      onChanged: (_) {
        if (_bathsError != null) setState(() => _bathsError = null);
      },
      decoration: InputDecoration(
        labelText: 'Baths',
        errorText: _bathsError,
        errorMaxLines: 2,
      ),
    );
    final sqftField = TextField(
      controller: _sqft,
      keyboardType: TextInputType.number,
      onChanged: (_) {
        if (_sqftError != null) setState(() => _sqftError = null);
      },
      decoration: InputDecoration(
        labelText: 'Sqft',
        errorText: _sqftError,
        errorMaxLines: 2,
      ),
    );

    return KiviloDrawer(
      title: const Text('Edit listing'),
      content: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          DecoratedBox(
            decoration: BoxDecoration(
              color: dark ? kivilo.surfaceRaised : Colors.transparent,
              borderRadius: BorderRadius.circular(14),
              border: dark ? Border.all(color: kivilo.hairline) : null,
            ),
            child: KiviloSegmentedControl<String>(
              value: _listingType,
              options: const [
                KiviloSegmentOption(value: 'RENT', label: 'For Rent'),
                KiviloSegmentOption(value: 'SALE', label: 'For Sale'),
              ],
              onChanged: (v) {
                if (v != null) setState(() => _listingType = v);
              },
            ),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _title,
            decoration: const InputDecoration(labelText: 'Headline'),
          ),
          const SizedBox(height: 10),
          TextField(
            controller: _price,
            keyboardType: TextInputType.number,
            onChanged: (_) {
              if (_priceError != null) setState(() => _priceError = null);
            },
            decoration: InputDecoration(
              labelText: 'Asking price (${data.currency})',
              hintText: _listingType == 'RENT' ? '6800' : '2400000',
              errorText: _priceError,
              errorMaxLines: 2,
            ),
          ),
          const SizedBox(height: 10),
          if (largeText) ...[
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(child: bedsField),
                const SizedBox(width: 8),
                Expanded(child: bathsField),
              ],
            ),
            const SizedBox(height: 10),
            sqftField,
          ] else
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(child: bedsField),
                const SizedBox(width: 8),
                Expanded(child: bathsField),
                const SizedBox(width: 8),
                Expanded(child: sqftField),
              ],
            ),
          const SizedBox(height: 12),
          Text('Floor level', style: text.labelLarge),
          const SizedBox(height: 6),
          Wrap(
            spacing: 8,
            runSpacing: 6,
            children: [
              for (final (value, label) in const [
                ('GROUND', 'Ground'),
                ('LOW_FLOOR', 'Low'),
                ('MID_FLOOR', 'Mid'),
                ('HIGH_FLOOR', 'High'),
                ('PENTHOUSE', 'Penthouse'),
              ])
                ChoiceChip(
                  label: Text(label),
                  selected: _floorLevel == value,
                  showCheckmark: false,
                  backgroundColor: blastDrawerCardBg(context, kivilo),
                  side: BorderSide(
                    color: _floorLevel == value
                        ? Colors.transparent
                        : kivilo.hairline,
                  ),
                  onSelected: (selected) =>
                      setState(() => _floorLevel = selected ? value : null),
                ),
            ],
          ),
          const SizedBox(height: 8),
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            value: _hideUnitNumber,
            activeThumbColor: kivilo.ctaBg,
            title: const Text('Hide exact unit number'),
            subtitle: const Text(
              'Shows block and floor level publicly instead of unit number.',
            ),
            onChanged: (v) => setState(() => _hideUnitNumber = v),
          ),
          const SizedBox(height: 8),
          Text('Furnishing', style: text.labelLarge),
          const SizedBox(height: 6),
          Wrap(
            spacing: 8,
            runSpacing: 6,
            children: [
              for (final (value, label) in const [
                ('FULLY_FURNISHED', 'Fully furnished'),
                ('PARTIALLY_FURNISHED', 'Partial'),
                ('UNFURNISHED', 'Unfurnished'),
              ])
                ChoiceChip(
                  label: Text(label),
                  selected: _furnishing == value,
                  showCheckmark: false,
                  backgroundColor: blastDrawerCardBg(context, kivilo),
                  side: BorderSide(
                    color: _furnishing == value
                        ? Colors.transparent
                        : kivilo.hairline,
                  ),
                  onSelected: (selected) =>
                      setState(() => _furnishing = selected ? value : null),
                ),
            ],
          ),
          const SizedBox(height: 10),
          InkWell(
            borderRadius: BorderRadius.circular(12),
            onTap: _saving ? null : _pickAvailableFrom,
            child: InputDecorator(
              decoration: InputDecoration(
                labelText: 'Available from',
                suffixIcon: _availableFrom != null
                    ? IconButton(
                        tooltip: 'Clear date',
                        onPressed: _saving
                            ? null
                            : () => setState(() => _availableFrom = null),
                        icon: const Icon(Icons.close, size: 18),
                      )
                    : const Icon(Icons.calendar_today_outlined, size: 18),
              ),
              child: Text(
                _availableFrom == null
                    ? 'Not specified'
                    : calendarDate(_availableFrom!),
                style: _availableFrom == null
                    ? text.bodyMedium?.copyWith(color: kivilo.inkSecondary)
                    : text.bodyLarge,
              ),
            ),
          ),
          const SizedBox(height: 12),
          OutlinedButton.icon(
            onPressed: _generating || _saving ? null : _generateCopy,
            icon: const Icon(Icons.description_outlined, size: 18),
            label: Text(
              _generating ? 'Drafting description...' : 'Draft description',
            ),
          ),
          const SizedBox(height: 4),
          Text(
            data.country == 'SG'
                ? 'Checks nearby MRT stations and schools against official data. Free: 3/day, Pro: unlimited.'
                : 'Free: 3/day, Pro: unlimited.',
            style: text.labelSmall?.copyWith(color: kivilo.inkSecondary),
          ),
          if (_warningNotice != null) ...[
            const SizedBox(height: 8),
            KiviloNotice(
              tone: KiviloTone.warning,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(_warningNotice!),
                  if (_quotaHit && widget.onUpgrade != null) ...[
                    const SizedBox(height: 8),
                    Align(
                      alignment: Alignment.centerLeft,
                      child: OutlinedButton(
                        style: blastInnerOutlinedButtonStyle(
                          context,
                          minimumSize: const Size(0, 40),
                          padding: const EdgeInsets.symmetric(horizontal: 14),
                        ),
                        onPressed: widget.onUpgrade,
                        child: const Text('Upgrade'),
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ],
          if (_notice != null) ...[
            const SizedBox(height: 8),
            KiviloNotice(tone: KiviloTone.success, child: Text(_notice!)),
          ],
          const SizedBox(height: 10),
          TextField(
            controller: _description,
            minLines: 4,
            maxLines: 7,
            style: text.bodyLarge?.copyWith(height: 1.45),
            decoration: const InputDecoration(
              labelText: 'Highlights & description',
              hintText: 'High floor, 5 min to MRT, unblocked view...',
            ),
          ),
          const SizedBox(height: 10),
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            value: _allowStagedOnPortals,
            activeThumbColor: kivilo.ctaBg,
            title: const Text('Include staged photos in portal exports'),
            subtitle: const Text(
              'Off by default so portal albums only include original photos.',
            ),
            onChanged: (v) => setState(() => _allowStagedOnPortals = v),
          ),
          const SizedBox(height: 10),

          // Collapsible Agent Details summary row
          AnimatedSize(
            duration: reduceMotion
                ? Duration.zero
                : const Duration(milliseconds: 200),
            curve: Curves.easeOutCubic,
            alignment: Alignment.topCenter,
            child: !_identityExpanded
                ? Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 14,
                      vertical: 10,
                    ),
                    decoration: BoxDecoration(
                      color: blastDrawerCardBg(context, kivilo),
                      borderRadius: BorderRadius.circular(14),
                    ),
                    child: Row(
                      children: [
                        Expanded(
                          child: Text(
                            'Agent details: $_agentSummary',
                            style: text.bodyMedium?.copyWith(color: kivilo.ink),
                          ),
                        ),
                        TextButton(
                          style: kiviloTertiaryStyle(context).copyWith(
                            minimumSize: const WidgetStatePropertyAll(
                              Size(0, 36),
                            ),
                            padding: const WidgetStatePropertyAll(
                              EdgeInsets.symmetric(horizontal: 8),
                            ),
                          ),
                          onPressed: () =>
                              setState(() => _identityExpanded = true),
                          child: const Text('Edit'),
                        ),
                      ],
                    ),
                  )
                : Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Text(
                        isMy ? 'Agent and firm details' : 'Agent details',
                        style: text.titleSmall,
                      ),
                      const SizedBox(height: 8),
                      Row(
                        children: [
                          Expanded(
                            child: TextField(
                              controller: _agentName,
                              onChanged: (_) => setState(() {}),
                              decoration: const InputDecoration(
                                labelText: 'Agent name',
                              ),
                            ),
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: TextField(
                              controller: _agentCea,
                              onChanged: (_) => setState(() {}),
                              decoration: InputDecoration(
                                labelText: isMy
                                    ? 'REN, REA or PEA number'
                                    : 'CEA registration',
                              ),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 10),
                      TextField(
                        controller: _whatsapp,
                        keyboardType: TextInputType.phone,
                        decoration: InputDecoration(
                          labelText: 'WhatsApp / contact number',
                          hintText: isMy ? '+60 12 345 6789' : '+65 9123 4567',
                        ),
                      ),
                      const SizedBox(height: 10),
                      TextField(
                        controller: _agencyName,
                        decoration: InputDecoration(
                          labelText: isMy ? 'Firm name' : 'Agency name',
                        ),
                      ),
                      const SizedBox(height: 10),
                      Row(
                        children: [
                          Expanded(
                            child: TextField(
                              controller: _agencyLicence,
                              decoration: InputDecoration(
                                labelText: isMy
                                    ? 'Firm registration number'
                                    : 'Agency licence',
                                hintText: isMy ? 'E(1)1234' : 'L3008022J',
                              ),
                            ),
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: TextField(
                              controller: _agencyPhone,
                              keyboardType: TextInputType.phone,
                              decoration: InputDecoration(
                                labelText: isMy
                                    ? 'Firm office phone'
                                    : 'Agency phone',
                                hintText: isMy ? '+60 3 2123 4567' : null,
                              ),
                            ),
                          ),
                        ],
                      ),
                      if (isMy) ...[
                        const SizedBox(height: 10),
                        TextField(
                          controller: _agencyAddress,
                          decoration: const InputDecoration(
                            labelText: 'Firm office address',
                            helperText: 'Required for printable Malaysia flyers.',
                          ),
                        ),
                      ],
                    ],
                  ),
          ),
        ],
      ),
      actions: [
        TextButton(
          onPressed: _saving ? null : () => Navigator.of(context).pop(),
          child: const Text('Cancel'),
        ),
        FilledButton(
          onPressed: _saving ? null : _save,
          child: Text(
            _saving
                ? 'Saving...'
                : widget.continueToPublish
                ? 'Continue to publish'
                : data.listing.published
                ? 'Save & update listing'
                : 'Save details',
          ),
        ),
      ],
    );
  }
}

// =============================================================================
// 2. BeforeYouPublishDrawer (Exception-Only)
// =============================================================================

Future<BeforePublishResult?> showBeforeYouPublishDrawer({
  required BuildContext context,
  required Api api,
  required PropertyListingWorkspace workspace,
  bool reopenClosed = false,
  BeforePublishDraft? initialDraft,
}) => showKiviloDrawer<BeforePublishResult>(
  context: context,
  builder: (_) => _BeforeYouPublishDrawer(
    api: api,
    workspace: workspace,
    reopenClosed: reopenClosed,
    initialDraft: initialDraft,
  ),
);

class _BeforeYouPublishDrawer extends StatefulWidget {
  const _BeforeYouPublishDrawer({
    required this.api,
    required this.workspace,
    this.reopenClosed = false,
    this.initialDraft,
  });

  final Api api;
  final PropertyListingWorkspace workspace;
  final bool reopenClosed;
  final BeforePublishDraft? initialDraft;

  @override
  State<_BeforeYouPublishDrawer> createState() =>
      _BeforeYouPublishDrawerState();
}

class _BeforeYouPublishDrawerState extends State<_BeforeYouPublishDrawer> {
  static const _identityFieldKeys = {
    'agentName',
    'agentCea',
    'whatsappNumber',
    'agencyName',
    'agencyLicence',
    'agencyPhone',
    'agencyAddress',
  };
  static const _authorityFieldKeys = {
    'authority',
    'authorityConfirmedAt',
    'authorityFormCode',
  };

  String _initialFieldValue(
    String? draftValue,
    String? baselineValue,
    String? listingValue,
  ) {
    final current = (listingValue ?? '').trim();
    final baseline = (baselineValue ?? '').trim();
    // If the agent updated this field in EditListingDetailsDrawer, keep the newer edit.
    if (current != baseline) return current;
    final d = draftValue?.trim();
    if (d != null && d.isNotEmpty) return d;
    return current;
  }

  late final TextEditingController _agentName = TextEditingController(
    text: _initialFieldValue(
      widget.initialDraft?.agentName,
      widget.initialDraft?.baselineAgentName,
      widget.workspace.listing.agentName,
    ),
  );
  late final TextEditingController _agentCea = TextEditingController(
    text: _initialFieldValue(
      widget.initialDraft?.agentCea,
      widget.initialDraft?.baselineAgentCea,
      widget.workspace.listing.agentCea,
    ),
  );
  late final TextEditingController _whatsappNumber = TextEditingController(
    text: _initialFieldValue(
      widget.initialDraft?.whatsappNumber,
      widget.initialDraft?.baselineWhatsappNumber,
      widget.workspace.listing.whatsappNumber,
    ),
  );
  late final TextEditingController _agencyName = TextEditingController(
    text: _initialFieldValue(
      widget.initialDraft?.agencyName,
      widget.initialDraft?.baselineAgencyName,
      widget.workspace.listing.agencyName,
    ),
  );
  late final TextEditingController _agencyLicence = TextEditingController(
    text: _initialFieldValue(
      widget.initialDraft?.agencyLicence,
      widget.initialDraft?.baselineAgencyLicence,
      widget.workspace.listing.agencyLicence,
    ),
  );
  late final TextEditingController _agencyPhone = TextEditingController(
    text: _initialFieldValue(
      widget.initialDraft?.agencyPhone,
      widget.initialDraft?.baselineAgencyPhone,
      widget.workspace.listing.agencyPhone,
    ),
  );
  late final TextEditingController _agencyAddress = TextEditingController(
    text: _initialFieldValue(
      widget.initialDraft?.agencyAddress,
      widget.initialDraft?.baselineAgencyAddress,
      widget.workspace.listing.agencyAddress,
    ),
  );
  // Only carry over an explicit manual permission tick if the listing's
  // authority scope (RENT vs SALE) did not change during editing.
  late bool _confirmedExternalAuthority =
      widget.initialDraft != null &&
      widget.initialDraft!.listingType == widget.workspace.listing.listingType &&
      widget.initialDraft!.confirmedExternalAuthority;
  bool _publishing = false;
  String? _error;

  BeforePublishDraft _currentDraft() {
    String? opt(TextEditingController c) {
      final v = c.text.trim();
      return v.isEmpty ? null : v;
    }

    final l = widget.workspace.listing;
    return BeforePublishDraft(
      listingType: l.listingType,
      agentName: opt(_agentName),
      agentCea: opt(_agentCea),
      whatsappNumber: opt(_whatsappNumber),
      agencyName: opt(_agencyName),
      agencyLicence: opt(_agencyLicence),
      agencyPhone: opt(_agencyPhone),
      agencyAddress: opt(_agencyAddress),
      baselineAgentName: l.agentName,
      baselineAgentCea: l.agentCea,
      baselineWhatsappNumber: l.whatsappNumber,
      baselineAgencyName: l.agencyName,
      baselineAgencyLicence: l.agencyLicence,
      baselineAgencyPhone: l.agencyPhone,
      baselineAgencyAddress: l.agencyAddress,
      confirmedExternalAuthority: _confirmedExternalAuthority,
    );
  }

  @override
  void dispose() {
    _agentName.dispose();
    _agentCea.dispose();
    _whatsappNumber.dispose();
    _agencyName.dispose();
    _agencyLicence.dispose();
    _agencyPhone.dispose();
    _agencyAddress.dispose();
    super.dispose();
  }

  String _fieldText(String field) => switch (field) {
    'agentName' => _agentName.text.trim(),
    'agentCea' => _agentCea.text.trim(),
    'whatsappNumber' => _whatsappNumber.text.trim(),
    'agencyName' => _agencyName.text.trim(),
    'agencyLicence' => _agencyLicence.text.trim(),
    'agencyPhone' => _agencyPhone.text.trim(),
    'agencyAddress' => _agencyAddress.text.trim(),
    _ => '',
  };

  Set<String> _requiredIdentityFields(ListingPreflight preflight) {
    final l = widget.workspace.listing;
    final isMy = widget.workspace.country == 'MY';
    return {
      ...preflight.missingIdentityFields,
      if ((l.agentName ?? '').trim().isEmpty) 'agentName',
      if ((l.agentCea ?? '').trim().isEmpty) 'agentCea',
      if ((l.whatsappNumber ?? '').trim().isEmpty) 'whatsappNumber',
      if ((l.agencyName ?? '').trim().isEmpty) 'agencyName',
      if ((l.agencyLicence ?? '').trim().isEmpty) 'agencyLicence',
      if (isMy && (l.agencyPhone ?? '').trim().isEmpty) 'agencyPhone',
    };
  }

  List<String> _stillMissingIdentityFields(ListingPreflight preflight) {
    final required = _requiredIdentityFields(preflight);
    const ordered = [
      'agentName',
      'agentCea',
      'whatsappNumber',
      'agencyName',
      'agencyLicence',
      'agencyPhone',
      'agencyAddress',
    ];
    return [
      for (final f in ordered)
        if (required.contains(f) && _fieldText(f).isEmpty) f,
      for (final f in required)
        if (!_identityFieldKeys.contains(f)) f,
    ];
  }

  String _joinPassedSummary(List<String> parts) {
    if (parts.isEmpty) return '';
    final joined = switch (parts.length) {
      1 => parts.first,
      2 => '${parts[0]} and ${parts[1]}',
      _ =>
        '${parts.sublist(0, parts.length - 1).join(', ')}, and ${parts.last}',
    };
    final cap = '${joined[0].toUpperCase()}${joined.substring(1)}';
    final isSingular =
        parts.length == 1 &&
        !parts.first.startsWith('your ') &&
        !RegExp(r'^(?:[2-9]|\d{2,})\s+photos$').hasMatch(parts.first);
    return '$cap ${isSingular ? 'looks' : 'look'} good';
  }

  Future<void> _publish() async {
    if (_publishing) return;
    final preflight = widget.workspace.resolvedPreflight;
    final l = widget.workspace.listing;
    final stillMissing = _stillMissingIdentityFields(preflight);
    if (stillMissing.isNotEmpty) {
      final labels = stillMissing
          .map(
            (f) => missingIdentityFieldLabel(
              f,
              country: widget.workspace.country,
            ),
          )
          .join(', ');
      setState(() => _error = 'Add $labels before publishing.');
      return;
    }
    if (!preflight.authorityVerified && !_confirmedExternalAuthority) {
      setState(
        () => _error =
            'Confirm that you have written permission from the owner to advertise this property.',
      );
      return;
    }

    setState(() {
      _publishing = true;
      _error = null;
    });
    try {
      final saved = await widget.api.upsertPropertyListing(
        widget.workspace.propertyId,
        published: true,
        reopenClosed: widget.reopenClosed ? true : null,
        listingType: l.listingType,
        title: l.title.trim().isEmpty
            ? widget.workspace.displayAddress
            : l.title.trim(),
        askingPrice: l.askingPrice,
        bedrooms: l.bedrooms,
        bathrooms: l.bathrooms,
        areaSqft: l.areaSqft,
        furnishing: l.furnishing,
        availableFrom: l.availableFrom,
        description: l.description,
        whatsappNumber: _whatsappNumber.text.trim().isEmpty
            ? l.whatsappNumber
            : _whatsappNumber.text.trim(),
        agentName: _agentName.text.trim().isEmpty
            ? l.agentName
            : _agentName.text.trim(),
        agentCea: _agentCea.text.trim().isEmpty
            ? l.agentCea
            : _agentCea.text.trim(),
        agencyName: _agencyName.text.trim().isEmpty
            ? l.agencyName
            : _agencyName.text.trim(),
        agencyLicence: _agencyLicence.text.trim().isEmpty
            ? l.agencyLicence
            : _agencyLicence.text.trim(),
        agencyPhone: _agencyPhone.text.trim().isEmpty
            ? l.agencyPhone
            : _agencyPhone.text.trim(),
        agencyAddress: _agencyAddress.text.trim().isEmpty
            ? l.agencyAddress
            : _agencyAddress.text.trim(),
        floorLevel: l.floorLevel,
        hideUnitNumber: l.hideUnitNumber,
        confirmExternalAuthority:
            !preflight.authorityVerified && _confirmedExternalAuthority
            ? true
            : null,
        allowStagedOnPortals: l.allowStagedOnPortals,
      );
      if (!mounted) return;
      Navigator.of(context).pop(BeforePublishPublished(saved));
    } catch (error) {
      if (mounted) setState(() => _error = plainError(error));
    } finally {
      if (mounted) setState(() => _publishing = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final preflight = widget.workspace.resolvedPreflight;
    final isMy = widget.workspace.country == 'MY';
    final requiredIdentity = _requiredIdentityFields(preflight);
    final stillMissing = _stillMissingIdentityFields(preflight);
    final hasIdentityInputs = requiredIdentity.isNotEmpty;
    final identityOk = stillMissing.isEmpty;
    final authorityOk =
        preflight.authorityVerified || _confirmedExternalAuthority;
    final photosCount = preflight.portalOriginalsCount;
    final hasPhotos = photosCount > 0;

    bool isHandledInIdentityOrAuthority(ListingPreflightIssue issue) {
      if (_identityFieldKeys.contains(issue.field) && issue.isBlock) {
        return true;
      }
      if (issue.field == 'identity' && issue.isBlock) return true;
      if (_authorityFieldKeys.contains(issue.field)) return true;
      return false;
    }

    final nonIdentityBlockers = preflight.issues
        .where(
          (i) =>
              i.isBlock &&
              !(_identityFieldKeys.contains(i.field) &&
                  _fieldText(i.field).isNotEmpty) &&
              !(i.field == 'identity' && identityOk) &&
              !(_authorityFieldKeys.contains(i.field) && authorityOk),
        )
        .toList();
    final visibleCopyIssues = preflight.issues
        .where((i) => !isHandledInIdentityOrAuthority(i))
        .toList();
    final copyHasBlocker = visibleCopyIssues.any((i) => i.isBlock);
    final canPublish =
        !_publishing &&
        nonIdentityBlockers.isEmpty &&
        identityOk &&
        authorityOk;

    final listing = widget.workspace.listing;
    final hasDescription = (listing.description ?? '').trim().isNotEmpty;
    final ceaAuthorityActive =
        preflight.authorityVerified &&
        (preflight.authoritySource == 'FORM_3' ||
            preflight.authoritySource == 'FORM_7');
    final authorityDateLabel =
        listing.authorityConfirmedAt != null &&
            DateTime.tryParse(listing.authorityConfirmedAt!) != null
        ? shortDate(listing.authorityConfirmedAt!)
        : null;

    // Build calm collapsed summary of all checks that already pass.
    final passedParts = <String>[
      if (!hasIdentityInputs)
        isMy ? 'your agent and firm details' : 'your agent details',
      if (preflight.authorityVerified && !ceaAuthorityActive)
        ownerPermissionLabel(preflight.authoritySource).toLowerCase(),
      if (hasPhotos) '$photosCount photo${photosCount == 1 ? '' : 's'}',
      if (hasDescription && visibleCopyIssues.isEmpty) 'description',
    ];

    return KiviloDrawer(
      title: const Text('Before you publish'),
      content: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          if (_error != null) ...[
            KiviloNotice(tone: KiviloTone.error, child: Text(_error!)),
            const SizedBox(height: 10),
          ],

          if (ceaAuthorityActive) ...[
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
              decoration: BoxDecoration(
                color: kivilo.greenSoft,
                borderRadius: BorderRadius.circular(14),
              ),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Icon(
                    Icons.check_circle_outline,
                    size: 18,
                    color: kivilo.green,
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      authorityDateLabel != null
                          ? '${ownerPermissionLabel(preflight.authoritySource)} ($authorityDateLabel)'
                          : ownerPermissionLabel(preflight.authoritySource),
                      style: text.labelLarge?.copyWith(
                        color: kivilo.green,
                        fontFeatures: const [FontFeature.tabularFigures()],
                      ),
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 10),
          ],

          // Collapsed summary strip of all passing checks
          if (passedParts.isNotEmpty) ...[
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
              decoration: BoxDecoration(
                color: kivilo.greenSoft,
                borderRadius: BorderRadius.circular(14),
              ),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Icon(
                    Icons.check_circle_outline,
                    size: 18,
                    color: kivilo.green,
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      _joinPassedSummary(passedParts),
                      style: text.labelLarge?.copyWith(
                        color: kivilo.green,
                        fontFeatures: const [FontFeature.tabularFigures()],
                      ),
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 10),
          ],

          // Exception 1: Missing identity fields (shown only when needed)
          if (hasIdentityInputs) ...[
            _CheckExceptionCard(
              passed: identityOk,
              title: isMy ? 'Your agent and firm details' : 'Your agent details',
              subtitle: identityOk
                  ? 'Ready to publish on your listing.'
                  : 'Add ${stillMissing.map((f) => missingIdentityFieldLabel(f, country: widget.workspace.country)).join(', ')}.',
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  if (requiredIdentity.contains('agentName')) ...[
                    const SizedBox(height: 10),
                    TextField(
                      controller: _agentName,
                      onChanged: (_) => setState(() {}),
                      decoration: blastInnerInputDecoration(
                        context,
                        labelText: 'Agent name',
                      ),
                    ),
                  ],
                  if (requiredIdentity.contains('agentCea')) ...[
                    const SizedBox(height: 8),
                    TextField(
                      controller: _agentCea,
                      onChanged: (_) => setState(() {}),
                      decoration: blastInnerInputDecoration(
                        context,
                        labelText: isMy
                            ? 'REN, REA or PEA number'
                            : 'CEA registration',
                      ),
                    ),
                  ],
                  if (requiredIdentity.contains('whatsappNumber')) ...[
                    const SizedBox(height: 8),
                    TextField(
                      controller: _whatsappNumber,
                      keyboardType: TextInputType.phone,
                      onChanged: (_) => setState(() {}),
                      decoration: blastInnerInputDecoration(
                        context,
                        labelText: 'WhatsApp / contact number',
                        hintText: isMy ? '+60 12 345 6789' : '+65 9123 4567',
                      ),
                    ),
                  ],
                  if (requiredIdentity.contains('agencyName')) ...[
                    const SizedBox(height: 8),
                    TextField(
                      controller: _agencyName,
                      onChanged: (_) => setState(() {}),
                      decoration: blastInnerInputDecoration(
                        context,
                        labelText: isMy ? 'Firm name' : 'Agency name',
                      ),
                    ),
                  ],
                  if (requiredIdentity.contains('agencyLicence')) ...[
                    const SizedBox(height: 8),
                    TextField(
                      controller: _agencyLicence,
                      onChanged: (_) => setState(() {}),
                      decoration: blastInnerInputDecoration(
                        context,
                        labelText: isMy
                            ? 'Firm registration number'
                            : 'Agency licence',
                        hintText: isMy ? 'E(1)1234' : 'L3008022J',
                      ),
                    ),
                  ],
                  if (requiredIdentity.contains('agencyPhone')) ...[
                    const SizedBox(height: 8),
                    TextField(
                      controller: _agencyPhone,
                      keyboardType: TextInputType.phone,
                      onChanged: (_) => setState(() {}),
                      decoration: blastInnerInputDecoration(
                        context,
                        labelText: 'Firm office phone',
                        hintText: '+60 3 2123 4567',
                      ),
                    ),
                  ],
                  if (requiredIdentity.contains('agencyAddress')) ...[
                    const SizedBox(height: 8),
                    TextField(
                      controller: _agencyAddress,
                      onChanged: (_) => setState(() {}),
                      decoration: blastInnerInputDecoration(
                        context,
                        labelText: 'Firm office address',
                      ),
                    ),
                  ],
                ],
              ),
            ),
            const SizedBox(height: 10),
          ],

          // Exception 2: Owner's permission (shown only when not already verified)
          if (!preflight.authorityVerified) ...[
            _CheckExceptionCard(
              passed: authorityOk,
              title: "Owner's permission",
              subtitle:
                  'Confirm you have written permission from the owner to advertise this property.',
              child: Padding(
                padding: const EdgeInsets.only(top: 6),
                child: CheckboxListTile(
                  value: _confirmedExternalAuthority,
                  contentPadding: EdgeInsets.zero,
                  controlAffinity: ListTileControlAffinity.leading,
                  activeColor: kivilo.ctaBg,
                  title: Text(
                    isMy
                        ? 'The owner has given me written permission to advertise this property.'
                        : 'The owner has given me written permission to advertise this property after receiving my name and CEA registration number.',
                    style: text.bodyMedium?.copyWith(
                      color: kivilo.ink,
                      fontWeight: FontWeight.w500,
                    ),
                  ),
                  onChanged: (v) =>
                      setState(() => _confirmedExternalAuthority = v == true),
                ),
              ),
            ),
            const SizedBox(height: 10),
          ],

          // Exception 3: Zero photos honest amber notice (non-blocking)
          if (!hasPhotos) ...[
            const _CheckExceptionCard(
              passed: false,
              isWarningOnly: true,
              title: 'Property photos',
              subtitle:
                  'No photos added yet. You can publish now and add photos later.',
            ),
            const SizedBox(height: 10),
          ],

          // Exception 4: Description blockers/warnings with direct inline Edit action
          if (visibleCopyIssues.isNotEmpty) ...[
            _CheckExceptionCard(
              passed: false,
              isWarningOnly: !copyHasBlocker,
              title: 'Check your description',
              subtitle:
                  '${visibleCopyIssues.length} item${visibleCopyIssues.length == 1 ? '' : 's'} to review before publishing.',
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const SizedBox(height: 8),
                  for (final issue in visibleCopyIssues)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 6),
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Icon(
                            issue.isBlock
                                ? Icons.error_outline
                                : Icons.warning_amber_outlined,
                            size: 16,
                            color: issue.isBlock ? kivilo.red : kivilo.amber,
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              issue.suggestion != null &&
                                      issue.suggestion!.trim().isNotEmpty
                                  ? '${issue.message} ${issue.suggestion!}'
                                  : issue.message,
                              style: text.bodySmall?.copyWith(
                                color: kivilo.ink,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  const SizedBox(height: 6),
                  OutlinedButton.icon(
                    style: blastInnerOutlinedButtonStyle(context),
                    onPressed: _publishing
                        ? null
                        : () => Navigator.of(
                            context,
                          ).pop(BeforePublishEditDetails(_currentDraft())),
                    icon: const Icon(Icons.edit_outlined, size: 16),
                    label: const Text('Edit title & description'),
                  ),
                ],
              ),
            ),
          ],
        ],
      ),
      actions: [
        TextButton(
          onPressed: _publishing ? null : () => Navigator.of(context).pop(),
          child: const Text('Cancel'),
        ),
        FilledButton(
          onPressed: canPublish ? _publish : null,
          child: Text(_publishing ? 'Publishing...' : 'Publish on Kivilo'),
        ),
      ],
    );
  }
}

class _CheckExceptionCard extends StatelessWidget {
  const _CheckExceptionCard({
    required this.passed,
    required this.title,
    required this.subtitle,
    this.isWarningOnly = false,
    this.child,
  });

  final bool passed;
  final bool isWarningOnly;
  final String title;
  final String subtitle;
  final Widget? child;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final iconColor = passed
        ? kivilo.green
        : isWarningOnly
        ? kivilo.amber
        : kivilo.red;
    final icon = passed
        ? Icons.check_circle_outline
        : isWarningOnly
        ? Icons.warning_amber_outlined
        : Icons.error_outline;

    return Material(
      color: blastDrawerCardBg(context, kivilo),
      borderRadius: BorderRadius.circular(16),
      clipBehavior: Clip.antiAlias,
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Icon(icon, size: 18, color: iconColor),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(title, style: text.titleSmall),
                      const SizedBox(height: 2),
                      Text(
                        subtitle,
                        style: text.bodySmall?.copyWith(
                          fontFeatures: const [FontFeature.tabularFigures()],
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
            ?child,
          ],
        ),
      ),
    );
  }
}

// =============================================================================
// 3. WhatsappRecipientDrawer
// =============================================================================

Future<WhatsappRecipient?> showWhatsappRecipientDrawer({
  required BuildContext context,
  required bool isSale,
  bool hasPhotos = true,
  String? publicUrl,
  String? cobrokeUrl,
  ValueChanged<String>? onOpenUrl,
}) => showKiviloDrawer<WhatsappRecipient>(
  context: context,
  builder: (sheetContext) {
    final kivilo = sheetContext.kivilo;
    final text = Theme.of(sheetContext).textTheme;
    final hasPublic =
        publicUrl != null && publicUrl.trim().isNotEmpty && onOpenUrl != null;
    final hasCobroke =
        cobrokeUrl != null && cobrokeUrl.trim().isNotEmpty && onOpenUrl != null;
    final linkPart = hasPhotos ? 'photos link' : 'listing link';
    return KiviloDrawer(
      title: const Text('Share on WhatsApp'),
      content: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            'Choose who you are sending this listing to.',
            style: text.bodySmall,
          ),
          const SizedBox(height: 12),
          Material(
            color: blastDrawerCardBg(sheetContext, kivilo),
            borderRadius: BorderRadius.circular(16),
            clipBehavior: Clip.antiAlias,
            child: Column(
              children: [
                _RecipientRow(
                  icon: KiviloWhatsAppIcon(size: 18, color: kivilo.green),
                  title: isSale ? 'A potential buyer' : 'A potential tenant',
                  subtitle: isSale
                      ? 'Asking price, unit details, $linkPart, and viewing note'
                      : 'Asking rent, unit details, $linkPart, and viewing note',
                  onTap: () => Navigator.of(
                    sheetContext,
                  ).pop(WhatsappRecipient.prospect),
                ),
                const Divider(height: 1, indent: 16, endIndent: 16),
                _RecipientRow(
                  icon: Icon(
                    Icons.handshake_outlined,
                    size: 18,
                    color: kivilo.ink,
                  ),
                  title: 'Another agent (co-broke)',
                  subtitle:
                      'Your registered details and contact number stay visible, with no enquiry buttons.',
                  onTap: () => Navigator.of(
                    sheetContext,
                  ).pop(WhatsappRecipient.cobrokeAgent),
                ),
                const Divider(height: 1, indent: 16, endIndent: 16),
                _RecipientRow(
                  icon: Icon(
                    Icons.person_outline,
                    size: 18,
                    color: kivilo.ink,
                  ),
                  title: 'The landlord',
                  subtitle: 'Live listing preview for the property owner',
                  onTap: () => Navigator.of(
                    sheetContext,
                  ).pop(WhatsappRecipient.landlord),
                ),
              ],
            ),
          ),
          if (hasPublic || hasCobroke) ...[
            const SizedBox(height: 12),
            KiviloButtonRow(
              spacing: 8,
              children: [
                if (hasPublic)
                  OutlinedButton.icon(
                    style: blastInnerOutlinedButtonStyle(sheetContext),
                    onPressed: () => onOpenUrl(publicUrl.trim()),
                    icon: const Icon(Icons.visibility_outlined, size: 16),
                    label: const Text('Preview listing page'),
                  ),
                if (hasCobroke)
                  OutlinedButton.icon(
                    style: blastInnerOutlinedButtonStyle(sheetContext),
                    onPressed: () => onOpenUrl(cobrokeUrl.trim()),
                    icon: const Icon(Icons.visibility_outlined, size: 16),
                    label: const Text('Preview unbranded page'),
                  ),
              ],
            ),
          ],
        ],
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(sheetContext).pop(),
          child: const Text('Cancel'),
        ),
      ],
    );
  },
);

class _RecipientRow extends StatelessWidget {
  const _RecipientRow({
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.onTap,
  });

  final Widget icon;
  final String title;
  final String subtitle;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    return InkWell(
      onTap: onTap,
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 60),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
          child: Row(
            children: [
              SizedBox(width: 28, child: Center(child: icon)),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(title, style: text.titleSmall),
                    const SizedBox(height: 2),
                    Text(subtitle, style: text.bodySmall),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              Icon(Icons.chevron_right, size: 18, color: kivilo.inkSubtle),
            ],
          ),
        ),
      ),
    );
  }
}

// =============================================================================
// 4. PartnerAgentLinkDrawer (with 1-tap SG Agency Chips)
// =============================================================================

Future<bool?> showPartnerAgentLinkDrawer({
  required BuildContext context,
  required Api api,
  required PropertyListingWorkspace workspace,
  ValueChanged<List<CobrokeGrantItem>>? onChanged,
}) => showKiviloDrawer<bool>(
  context: context,
  builder: (_) => _PartnerAgentLinkDrawer(
    api: api,
    workspace: workspace,
    onChanged: onChanged,
  ),
);

class _PartnerAgentLinkDrawer extends StatefulWidget {
  const _PartnerAgentLinkDrawer({
    required this.api,
    required this.workspace,
    this.onChanged,
  });

  final Api api;
  final PropertyListingWorkspace workspace;
  final ValueChanged<List<CobrokeGrantItem>>? onChanged;

  @override
  State<_PartnerAgentLinkDrawer> createState() =>
      _PartnerAgentLinkDrawerState();
}

class _PartnerAgentLinkDrawerState extends State<_PartnerAgentLinkDrawer> {
  static const _sgAgencies = [
    ('PropNex', 'PropNex Realty Pte Ltd', 'L3008022J'),
    ('ERA', 'ERA Realty Network Pte Ltd', 'L3002382K'),
    ('Huttons', 'Huttons Asia Pte Ltd', 'L3008899K'),
    ('OrangeTee', 'OrangeTee & Tie Pte Ltd', 'L3009250K'),
    ('SRI', 'SRI Pte Ltd', 'L3010738A'),
  ];

  late List<CobrokeGrantItem> _grants = List<CobrokeGrantItem>.from(
    widget.workspace.cobrokeGrants,
  );
  final _name = TextEditingController();
  final _cea = TextEditingController();
  final _phone = TextEditingController();
  final _agency = TextEditingController();
  final _licence = TextEditingController();
  final _agencyPhone = TextEditingController();
  bool _creating = false;
  bool _changed = false;
  String? _revokingId;
  String? _error;

  @override
  void dispose() {
    _name.dispose();
    _cea.dispose();
    _phone.dispose();
    _agency.dispose();
    _licence.dispose();
    _agencyPhone.dispose();
    super.dispose();
  }

  Future<void> _create() async {
    if (_creating) return;
    final isMy = widget.workspace.country == 'MY';
    if (_name.text.trim().isEmpty ||
        _cea.text.trim().isEmpty ||
        _phone.text.trim().isEmpty ||
        _agency.text.trim().isEmpty ||
        _licence.text.trim().isEmpty ||
        (isMy && _agencyPhone.text.trim().isEmpty)) {
      setState(
        () => _error = 'Fill in all partner agent details to create a link.',
      );
      return;
    }
    setState(() {
      _creating = true;
      _error = null;
    });
    try {
      final agencyPhone = _agencyPhone.text.trim();
      final created = await widget.api.createCobrokeGrant(
        widget.workspace.propertyId,
        cobrokeName: _name.text.trim(),
        cobrokeCea: _cea.text.trim(),
        cobrokePhone: _phone.text.trim(),
        cobrokeAgencyName: _agency.text.trim(),
        cobrokeAgencyLicence: _licence.text.trim(),
        cobrokeAgencyPhone: agencyPhone.isEmpty ? null : agencyPhone,
      );
      if (!mounted) return;
      _name.clear();
      _cea.clear();
      _phone.clear();
      _agency.clear();
      _licence.clear();
      _agencyPhone.clear();
      final nextGrants = [created, ..._grants];
      setState(() {
        _grants = nextGrants;
        _changed = true;
      });
      widget.onChanged?.call(nextGrants);
      await Clipboard.setData(ClipboardData(text: created.url));
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              'Created and copied link for ${created.cobrokeName}.',
            ),
          ),
        );
      }
    } catch (error) {
      if (mounted) setState(() => _error = plainError(error));
    } finally {
      if (mounted) setState(() => _creating = false);
    }
  }

  Future<void> _revoke(CobrokeGrantItem grant) async {
    if (_revokingId != null) return;
    setState(() {
      _revokingId = grant.id;
      _error = null;
    });
    try {
      await widget.api.revokeCobrokeGrant(
        widget.workspace.propertyId,
        grant.id,
      );
      if (!mounted) return;
      final nextGrants = _grants.where((g) => g.id != grant.id).toList();
      setState(() {
        _grants = nextGrants;
        _changed = true;
      });
      widget.onChanged?.call(nextGrants);
    } catch (error) {
      if (mounted) setState(() => _error = plainError(error));
    } finally {
      if (mounted) setState(() => _revokingId = null);
    }
  }

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final isMy = widget.workspace.country == 'MY';
    final activeGrants = _grants.where((g) => g.isActive).toList();

    return KiviloDrawer(
      title: const Text('Partner agent links'),
      content: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            'Your partner\'s name and contact details appear on their link, and enquiries go to them. Links close automatically when you stop advertising.',
            style: text.bodySmall,
          ),
          const SizedBox(height: 6),
          Text(
            'Confirm this partner agent has owner permission before they advertise.',
            style: text.bodySmall?.copyWith(color: kivilo.ink),
          ),
          if (_error != null) ...[
            const SizedBox(height: 10),
            KiviloNotice(tone: KiviloTone.error, child: Text(_error!)),
          ],
          if (activeGrants.isNotEmpty) ...[
            const SizedBox(height: 12),
            for (final grant in activeGrants)
              Container(
                margin: const EdgeInsets.only(bottom: 8),
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: blastDrawerCardBg(context, kivilo),
                  borderRadius: BorderRadius.circular(14),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(
                      '${grant.cobrokeName}, ${grant.cobrokeCea}',
                      style: text.titleSmall,
                    ),
                    Text(
                      (grant.cobrokeAgencyPhone != null &&
                              grant.cobrokeAgencyPhone!.trim().isNotEmpty)
                          ? '${grant.cobrokeAgencyName}, ${grant.cobrokeAgencyLicence}, ${grant.cobrokeAgencyPhone!.trim()}'
                          : '${grant.cobrokeAgencyName}, ${grant.cobrokeAgencyLicence}',
                      style: text.bodySmall,
                    ),
                    const SizedBox(height: 8),
                    KiviloButtonRow(
                      spacing: 8,
                      children: [
                        OutlinedButton.icon(
                          style: blastInnerOutlinedButtonStyle(context),
                          onPressed: () async {
                            await Clipboard.setData(
                              ClipboardData(text: grant.url),
                            );
                            if (context.mounted) {
                              ScaffoldMessenger.of(context).showSnackBar(
                                SnackBar(
                                  content: Text(
                                    'Copied link for ${grant.cobrokeName}.',
                                  ),
                                ),
                              );
                            }
                          },
                          icon: const KiviloCopyIcon(size: 16),
                          label: const Text('Copy link'),
                        ),
                        OutlinedButton(
                          style: blastInnerDangerOutlinedStyle(context),
                          onPressed: _revokingId != null
                              ? null
                              : () => _revoke(grant),
                          child: Text(
                            _revokingId == grant.id ? 'Removing...' : 'Remove',
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
          ],
          const SizedBox(height: 12),
          Text('Create partner link', style: text.titleSmall),
          if (!isMy) ...[
            const SizedBox(height: 8),
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: [
                for (final (shortLabel, fullAgency, licenceCode) in _sgAgencies)
                  ActionChip(
                    label: Text(shortLabel),
                    backgroundColor: blastDrawerCardBg(context, kivilo),
                    side: BorderSide(color: kivilo.hairline),
                    onPressed: () {
                      setState(() {
                        _agency.text = fullAgency;
                        _licence.text = licenceCode;
                      });
                    },
                  ),
              ],
            ),
          ],
          const SizedBox(height: 8),
          TextField(
            controller: _name,
            decoration: const InputDecoration(labelText: 'Partner agent name'),
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _cea,
                  decoration: InputDecoration(
                    labelText: isMy ? 'REN, REA or PEA' : 'CEA registration',
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: TextField(
                  controller: _phone,
                  keyboardType: TextInputType.phone,
                  decoration: InputDecoration(
                    labelText: 'Phone',
                    hintText: isMy ? '+60 12 345 6789' : '+65 9123 4567',
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _agency,
                  decoration: InputDecoration(
                    labelText: isMy ? 'Firm name' : 'Agency name',
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: TextField(
                  controller: _licence,
                  decoration: InputDecoration(
                    labelText: isMy ? 'Firm registration' : 'Agency licence',
                  ),
                ),
              ),
            ],
          ),
          if (isMy) ...[
            const SizedBox(height: 8),
            TextField(
              controller: _agencyPhone,
              keyboardType: TextInputType.phone,
              decoration: const InputDecoration(
                labelText: 'Partner firm office phone',
                hintText: '+60 3 2123 4567',
              ),
            ),
          ],
        ],
      ),
      actions: [
        TextButton(
          onPressed: _creating
              ? null
              : () => Navigator.of(context).pop(_changed),
          child: const Text('Done'),
        ),
        FilledButton(
          onPressed: _creating ? null : _create,
          child: Text(_creating ? 'Creating...' : 'Create & copy link'),
        ),
      ],
    );
  }
}

// =============================================================================
// 5. StopAdvertisingDrawer (Honest Outcome Breakdown)
// =============================================================================

Future<StopMarketingResult?> showStopAdvertisingDrawer({
  required BuildContext context,
  required Api api,
  required PropertyListingWorkspace workspace,
}) => showKiviloDrawer<StopMarketingResult>(
  context: context,
  builder: (_) => _StopAdvertisingDrawer(api: api, workspace: workspace),
);

class _StopAdvertisingDrawer extends StatefulWidget {
  const _StopAdvertisingDrawer({required this.api, required this.workspace});

  final Api api;
  final PropertyListingWorkspace workspace;

  @override
  State<_StopAdvertisingDrawer> createState() => _StopAdvertisingDrawerState();
}

class _StopAdvertisingDrawerState extends State<_StopAdvertisingDrawer> {
  late String _reason =
      widget.workspace.listing.listingType == 'SALE' ? 'SOLD' : 'RENTED';
  bool _autoWithdrawSocial = true;
  bool _submitting = false;
  String? _error;

  static const _reasons = [
    ('RENTED', 'Rented'),
    ('SOLD', 'Sold'),
    ('OPTION_ISSUED', 'Option issued'),
    ('WITHDRAWN', 'Owner withdrew'),
    ('AUTHORITY_ENDED', 'Agreement ended'),
  ];

  bool get _hasAutoWithdrawChannel =>
      widget.workspace.placements.any(
        (p) =>
            (p.channelKey.startsWith('social:telegram') ||
                p.channelKey.startsWith('social:facebook')) &&
            (p.status == 'LIVE' || p.status == 'UPDATE_REQUIRED'),
      ) ||
      widget.workspace.socialChannels.any(
        (c) =>
            c.enabled &&
            (c.provider == 'TELEGRAM_CHANNEL' || c.provider == 'FACEBOOK_PAGE'),
      );

  bool get _hasActiveInstagramPlacement => widget.workspace.placements.any(
    (p) =>
        p.channelKey.startsWith('social:instagram') &&
        (p.status == 'LIVE' || p.status == 'UPDATE_REQUIRED'),
  );

  bool get _hasActivePortalPlacement => widget.workspace.placements.any(
    (p) => p.isPortal && (p.status == 'LIVE' || p.status == 'UPDATE_REQUIRED'),
  );

  Future<void> _confirmStop() async {
    if (_submitting) return;
    setState(() {
      _submitting = true;
      _error = null;
    });
    try {
      final result = await widget.api.stopListingMarketing(
        widget.workspace.propertyId,
        reason: _reason,
        autoWithdrawSocial: _autoWithdrawSocial,
      );
      if (!mounted) return;
      Navigator.of(context).pop(result);
    } catch (error) {
      if (mounted) setState(() => _error = plainError(error));
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final steps = <String>[
      'Your Kivilo listing and partner links close immediately.',
      if (_hasAutoWithdrawChannel)
        'Connected Telegram and Facebook posts are removed automatically when selected below.',
      if (_hasActiveInstagramPlacement)
        'Instagram does not let apps delete posts automatically. You will need to delete your Instagram post in the Instagram app, then mark it removed here.',
      if (_hasActivePortalPlacement || !_hasActiveInstagramPlacement)
        'Any property portal listings need manual removal. We keep a checklist until you confirm them removed.',
    ];

    return KiviloDrawer(
      title: const Text('Stop advertising'),
      content: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: blastDrawerCardBg(context, kivilo),
              borderRadius: BorderRadius.circular(14),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('What happens next', style: text.labelLarge),
                for (var i = 0; i < steps.length; i++) ...[
                  SizedBox(height: i == 0 ? 6 : 4),
                  Text('${i + 1}. ${steps[i]}', style: text.bodySmall),
                ],
              ],
            ),
          ),
          if (_error != null) ...[
            const SizedBox(height: 10),
            KiviloNotice(tone: KiviloTone.error, child: Text(_error!)),
          ],
          const SizedBox(height: 12),
          Text('Reason', style: text.labelLarge),
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              for (final (code, label) in _reasons)
                ChoiceChip(
                  label: Text(label),
                  selected: _reason == code,
                  showCheckmark: false,
                  backgroundColor: blastDrawerCardBg(context, kivilo),
                  side: BorderSide(
                    color: _reason == code
                        ? Colors.transparent
                        : kivilo.hairline,
                  ),
                  onSelected: (selected) {
                    if (selected) setState(() => _reason = code);
                  },
                ),
            ],
          ),
          if (_hasAutoWithdrawChannel) ...[
            const SizedBox(height: 10),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              value: _autoWithdrawSocial,
              activeThumbColor: kivilo.ctaBg,
              title: const Text(
                'Remove connected Telegram and Facebook posts automatically',
              ),
              onChanged: (v) => setState(() => _autoWithdrawSocial = v),
            ),
          ],
        ],
      ),
      actions: [
        TextButton(
          onPressed: _submitting ? null : () => Navigator.of(context).pop(),
          child: const Text('Cancel'),
        ),
        FilledButton(
          style: kiviloDangerFilled,
          onPressed: _submitting ? null : _confirmStop,
          child: Text(_submitting ? 'Stopping...' : 'Stop advertising now'),
        ),
      ],
    );
  }
}

// =============================================================================
// 6. MalaysiaFirmAddressDrawer (Printable A4 Flyer Gate)
// =============================================================================

Future<PropertyListingWorkspace?> showMalaysiaFirmAddressDrawer({
  required BuildContext context,
  required Api api,
  required PropertyListingWorkspace workspace,
}) => showKiviloDrawer<PropertyListingWorkspace>(
  context: context,
  builder: (_) =>
      _MalaysiaFirmAddressDrawer(api: api, workspace: workspace),
);

class _MalaysiaFirmAddressDrawer extends StatefulWidget {
  const _MalaysiaFirmAddressDrawer({
    required this.api,
    required this.workspace,
  });

  final Api api;
  final PropertyListingWorkspace workspace;

  @override
  State<_MalaysiaFirmAddressDrawer> createState() =>
      _MalaysiaFirmAddressDrawerState();
}

class _MalaysiaFirmAddressDrawerState
    extends State<_MalaysiaFirmAddressDrawer> {
  final _address = TextEditingController();
  bool _saving = false;
  String? _error;

  @override
  void dispose() {
    _address.dispose();
    super.dispose();
  }

  Future<void> _saveAndContinue() async {
    if (_saving) return;
    final trimmed = _address.text.trim();
    if (trimmed.isEmpty) {
      setState(() => _error = 'Enter your firm office address to continue.');
      return;
    }
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      final l = widget.workspace.listing;
      final updated = await widget.api.savePropertyListing(
        widget.workspace.propertyId,
        {
          'published': l.published,
          'listingType': l.listingType,
          'title': l.title.trim().isEmpty
              ? widget.workspace.displayAddress
              : l.title.trim(),
          'askingPrice': l.askingPrice,
          'bedrooms': l.bedrooms,
          'bathrooms': l.bathrooms,
          'areaSqft': l.areaSqft,
          'furnishing': l.furnishing,
          'floorLevel': l.floorLevel,
          'hideUnitNumber': l.hideUnitNumber,
          'availableFrom': l.availableFrom,
          'description': l.description,
          'whatsappNumber': l.whatsappNumber,
          'agentName': l.agentName,
          'agentCea': l.agentCea,
          'agencyName': l.agencyName,
          'agencyLicence': l.agencyLicence,
          'agencyPhone': l.agencyPhone,
          'agencyAddress': trimmed,
          'allowStagedOnPortals': l.allowStagedOnPortals,
        },
      );
      if (!mounted) return;
      Navigator.of(context).pop(updated);
    } catch (error) {
      if (mounted) setState(() => _error = plainError(error));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return KiviloDrawer(
      title: const Text('Add your firm office address'),
      content: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            'Add your firm office address for Malaysia flyers. We will save it to this listing and include it on your PDF.',
            style: text.bodySmall,
          ),
          if (_error != null) ...[
            const SizedBox(height: 10),
            KiviloNotice(tone: KiviloTone.error, child: Text(_error!)),
          ],
          const SizedBox(height: 12),
          TextField(
            controller: _address,
            decoration: const InputDecoration(
              labelText: 'Firm office address',
              hintText: 'Level 12, Menara KL, 50450 Kuala Lumpur',
            ),
          ),
        ],
      ),
      actions: [
        TextButton(
          onPressed: _saving ? null : () => Navigator.of(context).pop(),
          child: const Text('Cancel'),
        ),
        FilledButton(
          onPressed: _saving ? null : _saveAndContinue,
          child: Text(_saving ? 'Saving...' : 'Save & download PDF'),
        ),
      ],
    );
  }
}

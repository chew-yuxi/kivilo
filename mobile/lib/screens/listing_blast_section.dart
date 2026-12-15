import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:gal/gal.dart';

import '../l10n/l10n.dart';
import '../models/floor_plan.dart';
import '../models/listing.dart';
import '../models/maintenance.dart';
import '../services/api.dart';
import '../services/apple_billing.dart';
import '../services/external_url.dart';
import '../services/play_billing.dart';
import '../services/store_billing.dart';
import '../services/watermark_exporter.dart';
import '../services/whatsapp_share.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_icons.dart';
import '../ui/kivilo_format.dart';
import '../ui/kivilo_layout.dart';
import '../ui/kivilo_skeleton.dart';
import '../ui/kivilo_theme.dart';
import '../widgets/floor_plan_map.dart';
import 'billing_screen.dart';

/// Embedded "Listing & Blast" tab inside MarketingPhotosScreen.
/// Lets agents publish a trackable public listing link, copy channel-tagged links
/// & portal copy for PropertyGuru/99.co/PropNex/EdgeProp/WhatsApp, open their
/// signed-in portal accounts, and track views/clicks/enquiries by channel.
class ListingBlastSection extends StatefulWidget {
  const ListingBlastSection({
    super.key,
    required this.propertyId,
    required this.api,
    this.freshOnly = false,
    this.billing,
  });

  final String propertyId;
  final Api api;
  final bool freshOnly;
  final StoreBilling? billing;

  @override
  State<ListingBlastSection> createState() => _ListingBlastSectionState();
}

class _ListingBlastSectionState extends State<ListingBlastSection> {
  late Loading<PropertyListingWorkspace> _loading = widget.api.load(
    () => widget.api.propertyListing(widget.propertyId),
    savedFirst: !widget.freshOnly,
    retainKey: widget.freshOnly ? null : 'listing:${widget.propertyId}',
  );

  final _title = TextEditingController();
  final _price = TextEditingController();
  final _beds = TextEditingController();
  final _baths = TextEditingController();
  final _sqft = TextEditingController();
  final _whatsapp = TextEditingController();
  final _agentName = TextEditingController();
  final _agentCea = TextEditingController();
  final _agencyName = TextEditingController();
  final _description = TextEditingController();

  PropertyListingWorkspace? _hydratedSnapshot;

  StoreBilling? get _billing =>
      widget.billing ?? AppleBilling.current ?? PlayBilling.current;

  Future<void> _openUpgrade() async {
    final billing = _billing;
    if (billing == null || !mounted) return;
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => BillingScreen(api: widget.api, billing: billing),
      ),
    );
    if (mounted) await _refresh();
  }

  void _showErrorSnackBar(Object error) {
    final billing = _billing;
    final canUpgrade = billing != null && isQuotaUpgradeError(error);
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(plainError(error)),
        action: canUpgrade
            ? SnackBarAction(
                label: t.upgradeShort,
                onPressed: () => unawaited(_openUpgrade()),
              )
            : null,
      ),
    );
  }
  PropertyListingWorkspace? _lastData;
  String _listingType = 'RENT';
  String? _furnishing;
  String? _availableFrom;
  bool _saving = false;
  bool _generating = false;
  bool _exportingFloorPlan = false;
  bool _showAgentDetails = false;
  String? _message;
  String? _verificationNote;
  String? _priceError;
  String? _bedsError;
  String? _bathsError;
  String? _sqftError;

  @override
  void dispose() {
    _title.dispose();
    _price.dispose();
    _beds.dispose();
    _baths.dispose();
    _sqft.dispose();
    _whatsapp.dispose();
    _agentName.dispose();
    _agentCea.dispose();
    _agencyName.dispose();
    _description.dispose();
    super.dispose();
  }

  static bool _listingFieldsChanged(
    PropertyListingInfo a,
    PropertyListingInfo b,
  ) =>
      a.listingType != b.listingType ||
      a.title.trim() != b.title.trim() ||
      a.askingPrice != b.askingPrice ||
      a.bedrooms != b.bedrooms ||
      a.bathrooms != b.bathrooms ||
      a.areaSqft != b.areaSqft ||
      a.furnishing != b.furnishing ||
      a.availableFrom != b.availableFrom ||
      (a.whatsappNumber ?? '').trim() != (b.whatsappNumber ?? '').trim() ||
      (a.description ?? '').trim() != (b.description ?? '').trim() ||
      (a.agentName ?? '').trim() != (b.agentName ?? '').trim() ||
      (a.agentCea ?? '').trim() != (b.agentCea ?? '').trim() ||
      (a.agencyName ?? '').trim() != (b.agencyName ?? '').trim();

  void _applyListingFields(PropertyListingWorkspace data) {
    _hydratedSnapshot = data;
    final l = data.listing;
    _title.text = l.title;
    _price.text = l.askingPrice?.toString() ?? '';
    _beds.text = l.bedrooms?.toString() ?? '';
    _baths.text = l.bathrooms?.toString() ?? '';
    _sqft.text = l.areaSqft?.toString() ?? '';
    _whatsapp.text = l.whatsappNumber ?? '';
    _agentName.text = l.agentName ?? '';
    _agentCea.text = l.agentCea ?? '';
    _agencyName.text = l.agencyName ?? '';
    _showAgentDetails =
        _agentName.text.trim().isEmpty &&
        _agentCea.text.trim().isEmpty &&
        _agencyName.text.trim().isEmpty;
    _description.text = l.description ?? '';
    _listingType = l.listingType;
    _furnishing = l.furnishing;
    _availableFrom = l.availableFrom;
    _priceError = null;
    _bedsError = null;
    _bathsError = null;
    _sqftError = null;
  }

  void _hydrate(PropertyListingWorkspace data) {
    final prev = _hydratedSnapshot;
    if (prev == null) {
      _applyListingFields(data);
      return;
    }
    if (!_hasUnsavedEdits(prev)) {
      if (_listingFieldsChanged(prev.listing, data.listing)) {
        _applyListingFields(data);
      } else {
        _hydratedSnapshot = data;
      }
    }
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
      return (
        value: null,
        error: minError ?? 'Enter $min or more',
      );
    }
    if (max != null && parsed > max) {
      return (value: null, error: 'Max $max');
    }
    return (value: parsed, error: null);
  }

  String? _normText(String? raw) {
    final trimmed = (raw ?? '').trim();
    return trimmed.isEmpty ? null : trimmed;
  }

  bool _hasUnsavedEdits(PropertyListingWorkspace data) {
    final l = data.listing;
    final priceParsed = _parseOptionalInt(_price.text, min: 0, max: 500000000);
    final bedsParsed = _parseOptionalInt(_beds.text, min: 0, max: 20);
    final bathsParsed = _parseOptionalInt(_baths.text, min: 0, max: 20);
    final sqftParsed = _parseOptionalInt(
      _sqft.text,
      min: 100,
      max: 100000,
      minError: 'Minimum 100 sqft',
    );
    return _listingType != l.listingType ||
        _title.text.trim() != l.title.trim() ||
        priceParsed.error != null ||
        priceParsed.value != l.askingPrice ||
        bedsParsed.error != null ||
        bedsParsed.value != l.bedrooms ||
        bathsParsed.error != null ||
        bathsParsed.value != l.bathrooms ||
        sqftParsed.error != null ||
        sqftParsed.value != l.areaSqft ||
        _furnishing != l.furnishing ||
        _availableFrom != l.availableFrom ||
        _normText(_whatsapp.text) != _normText(l.whatsappNumber) ||
        _normText(_description.text) != _normText(l.description) ||
        _normText(_agentName.text) != _normText(l.agentName) ||
        _normText(_agentCea.text) != _normText(l.agentCea) ||
        _normText(_agencyName.text) != _normText(l.agencyName);
  }

  Future<PropertyListingWorkspace?> _refresh() async {
    final hadData = _lastData != null;
    final next = widget.api.load(
      () => widget.api.propertyListing(widget.propertyId),
      savedFirst: false,
      retainKey: 'listing:${widget.propertyId}',
    );
    if (!mounted) return null;
    setState(() => _loading = next);
    try {
      return await next.fresh;
    } catch (error) {
      final refusal =
          error is ApiFailure &&
          const {401, 403, 404}.contains(error.statusCode);
      if (mounted && hadData && !refusal && identical(_loading, next)) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(plainError(error))),
        );
      }
      return null;
    }
  }

  Future<PropertyListingWorkspace?> _save(
    PropertyListingWorkspace current, {
    required bool publish,
  }) async {
    final priceParsed = _parseOptionalInt(_price.text, min: 0, max: 500000000);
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
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Check the highlighted fields and try again.'),
        ),
      );
      return null;
    }

    setState(() {
      _saving = true;
      _message = null;
      _priceError = null;
      _bedsError = null;
      _bathsError = null;
      _sqftError = null;
    });
    try {
      final saved = await widget.api.savePropertyListing(widget.propertyId, {
        'published': publish,
        'listingType': _listingType,
        'title': _title.text.trim().isEmpty
            ? current.propertyAddress
            : _title.text.trim(),
        'askingPrice': priceParsed.value,
        'bedrooms': bedsParsed.value,
        'bathrooms': bathsParsed.value,
        'areaSqft': sqftParsed.value,
        'furnishing': _furnishing,
        'availableFrom': _availableFrom,
        'description': _description.text.trim().isEmpty
            ? null
            : _description.text.trim(),
        'whatsappNumber': _whatsapp.text.trim().isEmpty
            ? null
            : _whatsapp.text.trim(),
        'agentName': _agentName.text.trim().isEmpty
            ? null
            : _agentName.text.trim(),
        'agentCea': _agentCea.text.trim().isEmpty
            ? null
            : _agentCea.text.trim(),
        'agencyName': _agencyName.text.trim().isEmpty
            ? null
            : _agencyName.text.trim(),
      });
      if (!mounted) return null;
      _applyListingFields(saved);
      _lastData = saved;
      setState(() {
        _loading = widget.api.load(
          () async => saved,
          savedFirst: false,
          retainKey: 'listing:${widget.propertyId}',
        );
        _message = publish
            ? 'Listing is live and ready to blast.'
            : 'Listing saved as draft.';
      });
      return saved;
    } catch (error) {
      if (mounted) {
        _showErrorSnackBar(error);
      }
      return null;
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _generateCopy() async {
    if (_generating || _saving) return;
    final priceParsed = _parseOptionalInt(_price.text, min: 0, max: 500000000);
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
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Check the highlighted fields and try again.'),
        ),
      );
      return;
    }
    setState(() {
      _generating = true;
      _message = null;
      _verificationNote = null;
      _priceError = null;
      _bedsError = null;
      _bathsError = null;
      _sqftError = null;
    });
    try {
      final rawHighlights = _description.text.trim();
      final clippedHighlights = rawHighlights.length > 4000
          ? rawHighlights.substring(0, 4000)
          : rawHighlights;
      final result = await widget.api.generateListingCopy(widget.propertyId, {
        'listingType': _listingType,
        'askingPrice': priceParsed.value,
        'bedrooms': bedsParsed.value,
        'bathrooms': bathsParsed.value,
        'areaSqft': sqftParsed.value,
        'furnishing': _furnishing,
        'highlights': clippedHighlights.isEmpty ? null : clippedHighlights,
      });
      if (!mounted) return;
      if (result.headline.isNotEmpty) _title.text = result.headline;
      if (result.description.isNotEmpty) _description.text = result.description;
      setState(() {
        _verificationNote = !result.verified ? result.verificationNote : null;
        _message = result.verified
            ? 'Verified with OneMap and MOE data. Review before publishing.'
            : 'Drafted description from your property details. Review before publishing.';
      });
    } catch (error) {
      if (mounted) {
        _showErrorSnackBar(error);
      }
    } finally {
      if (mounted) setState(() => _generating = false);
    }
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

  Future<void> _copyPortalText(
    PropertyListingWorkspace data,
    ListingChannel channel,
  ) async {
    final rawCopy = channel.portalCopy;
    if (rawCopy == null) return;
    if (_hasUnsavedEdits(data)) {
      final choice = await showKiviloDrawer<String>(
        context: context,
        builder: (sheetContext) => KiviloDrawer(
          title: const Text('Unsaved listing changes'),
          content: const Text(
            'You have unsaved edits. Save your listing first so the copied portal text includes your latest price, date and description.',
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(sheetContext, 'copy_only'),
              child: const Text('Copy saved text'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(sheetContext, 'save_and_copy'),
              child: const Text('Save & copy'),
            ),
          ],
        ),
      );
      if (!mounted || choice == null) return;
      if (choice == 'save_and_copy') {
        final refreshed = await _save(data, publish: data.listing.published);
        if (!mounted || refreshed == null) return;
        final updatedCopy = refreshed.channels
            .where((c) => c.key == channel.key)
            .firstOrNull
            ?.portalCopy;
        if (updatedCopy != null) {
          await _copy(updatedCopy, 'Copied ${channel.label} listing text');
        }
        return;
      }
    }
    await _copy(rawCopy, 'Copied ${channel.label} listing text');
  }

  Future<void> _copy(String text, String toast) async {
    await Clipboard.setData(ClipboardData(text: text));
    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(toast)));
    }
  }

  Future<void> _shareListingWhatsApp(
    PropertyListingWorkspace data,
    String url,
  ) async {
    var currentData = data;
    var shareUrl = url;
    if (_hasUnsavedEdits(data)) {
      final choice = await showKiviloDrawer<String>(
        context: context,
        builder: (sheetContext) => KiviloDrawer(
          title: const Text('Unsaved listing changes'),
          content: const Text(
            'You have unsaved edits. Save your listing first so the shared link shows your latest price, date and description.',
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(sheetContext, 'share_only'),
              child: const Text('Share saved listing'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(sheetContext, 'save_and_share'),
              child: const Text('Save & share'),
            ),
          ],
        ),
      );
      if (!mounted || choice == null) return;
      if (choice == 'save_and_share') {
        final refreshed = await _save(data, publish: data.listing.published);
        if (!mounted || refreshed == null) return;
        currentData = refreshed;
        shareUrl =
            refreshed.channels
                .where((c) => c.key == 'whatsapp')
                .firstOrNull
                ?.trackedUrl ??
            refreshed.listing.publicUrl ??
            url;
      }
    }
    try {
      await shareOnWhatsApp(
        whatsappListingMessage(
          address: currentData.propertyAddress,
          listingLink: shareUrl,
          headline: currentData.listing.title,
        ),
      );
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(plainError(error))));
      }
    }
  }

  Future<void> _openExternal(String rawUrl) async {
    final uri = Uri.tryParse(rawUrl);
    if (uri == null) return;
    try {
      await openWebUrl(uri, failureMessage: t.couldNotOpenLink);
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(plainError(error))));
      }
    }
  }

  Future<Uint8List> _floorPlanBytes(
    PropertyListingWorkspace data,
    PropertyFloorPlan plan,
  ) async {
    final Uint8List raw;
    if (plan.memoryBytes != null) {
      raw = plan.memoryBytes!;
    } else {
      final client = Dio(
        BaseOptions(
          connectTimeout: const Duration(seconds: 15),
          receiveTimeout: const Duration(seconds: 30),
        ),
      );
      try {
        final res = await client.get<List<int>>(
          plan.url,
          options: Options(responseType: ResponseType.bytes),
        );
        raw = Uint8List.fromList(res.data ?? const []);
      } finally {
        client.close();
      }
    }
    final agent = _normText(_agentName.text);
    final agency = _normText(_agencyName.text);
    final cea = _normText(_agentCea.text);
    final whatsapp = _normText(_whatsapp.text);
    if (agent == null && agency == null) return raw;
    return WatermarkExporter.compose(
      raw,
      WatermarkOptions(
        agentName: agent,
        branding: AgentBranding(
          agencyName: agency ?? '',
          ceaRegistration: cea,
          phone: whatsapp,
        ),
        includeBranding: true,
        isVirtuallyStaged: false,
        country: data.country,
      ),
    );
  }

  Future<void> _shareFloorPlan(
    PropertyListingWorkspace data,
    PropertyFloorPlan plan,
  ) async {
    if (_exportingFloorPlan) return;
    setState(() => _exportingFloorPlan = true);
    try {
      final bytes = await _floorPlanBytes(data, plan);
      await WatermarkExporter.shareBytes(
        bytes,
        name: 'floor-plan-${plan.label.replaceAll(RegExp(r"[^A-Za-z0-9]+"), "-").toLowerCase()}',
        text: data.propertyAddress,
      );
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(plainError(error))),
        );
      }
    } finally {
      if (mounted) setState(() => _exportingFloorPlan = false);
    }
  }

  Future<void> _saveFloorPlanToPhotos(
    PropertyListingWorkspace data,
    PropertyFloorPlan plan,
  ) async {
    if (_exportingFloorPlan) return;
    setState(() => _exportingFloorPlan = true);
    try {
      final bytes = await _floorPlanBytes(data, plan);
      final name =
          'Kivilo-FloorPlan-${DateTime.now().microsecondsSinceEpoch}';
      await Gal.putImageBytes(bytes, name: name);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(t.floorPlanSavedToPhotos)),
        );
      }
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(plainError(error))),
        );
      }
    } finally {
      if (mounted) setState(() => _exportingFloorPlan = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final dark = Theme.of(context).brightness == Brightness.dark;
    final text = Theme.of(context).textTheme;
    return StreamBuilder<PropertyListingWorkspace>(
      initialData: _loading.latest,
      stream: _loading.stream,
      builder: (context, snapshot) {
        final refusal =
            snapshot.hasError &&
            snapshot.error is ApiFailure &&
            const {401, 403, 404}.contains(
              (snapshot.error as ApiFailure).statusCode,
            );
        if (snapshot.hasData) {
          _lastData = snapshot.data!;
        }
        final data = snapshot.data ?? (refusal ? null : _lastData);
        if (snapshot.hasError && (data == null || refusal)) {
          return KiviloMessage(
            icon: Icons.cloud_off_outlined,
            title: 'Could not load listing settings',
            body: plainError(snapshot.error!),
            actionLabel: 'Try again',
            onAction: _refresh,
          );
        }
        if (data == null) {
          return const KiviloListSkeleton(rows: 4);
        }
        _hydrate(data);
        final listing = data.listing;
        final stats = data.analytics;

        return RefreshIndicator(
          onRefresh: _refresh,
          child: ListView(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: kiviloScreenPadding,
            children: [
              Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: kivilo.surface,
                  borderRadius: BorderRadius.circular(16),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Wrap(
                      alignment: WrapAlignment.spaceBetween,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      spacing: 8,
                      runSpacing: 6,
                      children: [
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 10,
                            vertical: 4,
                          ),
                          decoration: BoxDecoration(
                            color: listing.published
                                ? kivilo.greenSoft
                                : kivilo.surfaceRaised,
                            borderRadius: BorderRadius.circular(99),
                          ),
                          child: Text(
                            listing.published
                                ? t.listingStatusPublished
                                : t.listingStatusDraft,
                            style: text.labelMedium?.copyWith(
                              color: listing.published
                                  ? kivilo.green
                                  : kivilo.inkSecondary,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ),
                        if (listing.published && listing.publicUrl != null)
                          TextButton.icon(
                            style: TextButton.styleFrom(
                              minimumSize: const Size(0, 40),
                              padding: const EdgeInsets.symmetric(
                                horizontal: 10,
                              ),
                              tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                            ),
                            onPressed: () => _openExternal(listing.publicUrl!),
                            icon: const Icon(
                              Icons.visibility_outlined,
                              size: 16,
                            ),
                            label: Text(t.listingPreview),
                          ),
                      ],
                    ),
                    if (listing.published && listing.publicUrl != null) ...[
                      const SizedBox(height: 12),
                      FilledButton.icon(
                        onPressed: () {
                          final whatsappUrl =
                              data.channels
                                  .where((c) => c.key == 'whatsapp')
                                  .firstOrNull
                                  ?.trackedUrl ??
                              listing.publicUrl!;
                          unawaited(_shareListingWhatsApp(data, whatsappUrl));
                        },
                        icon: const KiviloWhatsAppIcon(size: 18),
                        label: Text(t.shareOnWhatsApp),
                      ),
                      for (final cobrokeUrl in [
                        listing.cobrokeUrl ??
                            data.channels
                                .where((c) => c.key == 'cobroke')
                                .firstOrNull
                                ?.trackedUrl,
                      ])
                        if (cobrokeUrl != null) ...[
                          const SizedBox(height: 8),
                          OutlinedButton.icon(
                            onPressed: () => _copy(
                              cobrokeUrl,
                              'Copied unbranded co-broke link',
                            ),
                            icon: const Icon(Icons.link_outlined, size: 16),
                            label: const Text('Copy co-broke link (unbranded)'),
                          ),
                        ],
                    ],
                  ],
                ),
              ),
              if (listing.slug != null) ...[
                const SizedBox(height: 16),
                KiviloSectionHeading(title: t.listingAnalyticsHeading),
                const SizedBox(height: 8),
                LayoutBuilder(
                  builder: (context, constraints) {
                    const spacing = 8.0;
                    final columns = constraints.maxWidth >= 240 ? 2 : 1;
                    final tileWidth =
                        (constraints.maxWidth - spacing * (columns - 1)) /
                        columns;
                    final boxes = [
                      _StatBox(
                        label: t.listingStatViews,
                        value: '${stats.totalViews}',
                        sub: t.listingStatUniqueCount(stats.uniqueVisitors),
                      ),
                      _StatBox(
                        label: t.listingStatEnquiries,
                        value: '${stats.enquiriesCount}',
                        highlight: true,
                      ),
                      _StatBox(
                        label: t.listingStatWhatsappCalls,
                        value: '${stats.whatsappClicks + stats.callClicks}',
                      ),
                      _StatBox(
                        label: t.listingStatPhotoClicks,
                        value: '${stats.photoClicks}',
                      ),
                    ];
                    return Wrap(
                      spacing: spacing,
                      runSpacing: spacing,
                      children: [
                        for (final box in boxes)
                          SizedBox(width: tileWidth, child: box),
                      ],
                    );
                  },
                ),
                if (stats.bySource.isNotEmpty) ...[
                  const SizedBox(height: 10),
                  Card(
                    child: Column(
                      children: [
                        for (var i = 0; i < stats.bySource.length; i++) ...[
                          if (i > 0) const Divider(height: 1),
                          ListTile(
                            dense: true,
                            title: Text(stats.bySource[i].label),
                            subtitle: Text(
                              '${stats.bySource[i].views} views, ${stats.bySource[i].uniqueVisitors} unique, ${stats.bySource[i].whatsappClicks + stats.bySource[i].callClicks} taps',
                            ),
                            trailing: Text(
                              '${stats.bySource[i].enquiries} leads',
                              style: text.labelMedium?.copyWith(
                                color: kivilo.accent,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                ],
                if (data.enquiries.isNotEmpty) ...[
                  const SizedBox(height: 14),
                  const KiviloSectionHeading(title: 'Recent enquiries'),
                  const SizedBox(height: 8),
                  Card(
                    child: Column(
                      children: [
                        for (var i = 0; i < data.enquiries.length; i++) ...[
                          if (i > 0) const Divider(height: 1),
                          ListTile(
                            title: Text(
                              '${data.enquiries[i].name}, ${data.enquiries[i].contact}',
                            ),
                            subtitle: Text(
                              [
                                'via ${data.enquiries[i].sourceLabel}',
                                if (data.enquiries[i].message != null)
                                  data.enquiries[i].message!,
                              ].join('\n'),
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                ],
                for (final shareChannels in [
                  data.channels.where((c) => !c.isPortal).toList(),
                ])
                  if (shareChannels.isNotEmpty) ...[
                    const SizedBox(height: kiviloSectionGap),
                    const KiviloSectionHeading(
                      title: 'Share links',
                      subtitle:
                          'Share your Kivilo page on WhatsApp, social posts, or with co-broke agents.',
                    ),
                    const SizedBox(height: 8),
                    if (!listing.published) ...[
                      const KiviloNotice(
                        tone: KiviloTone.warning,
                        child: Text(
                          'Publish this listing first so the tracked link works',
                        ),
                      ),
                      const SizedBox(height: 8),
                    ],
                    Card(
                      child: Column(
                        children: [
                          for (var i = 0; i < shareChannels.length; i++) ...[
                            if (i > 0) const Divider(height: 1),
                            Padding(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 12,
                                vertical: 10,
                              ),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Row(
                                    children: [
                                      Expanded(
                                        child: Text(
                                          shareChannels[i].label,
                                          style: text.titleSmall,
                                        ),
                                      ),
                                      if (shareChannels[i].portalUrl != null &&
                                          shareChannels[i].portalCta != null)
                                        TextButton.icon(
                                          onPressed: () => _openExternal(
                                            shareChannels[i].portalUrl!,
                                          ),
                                          icon: const Icon(
                                            Icons.open_in_new,
                                            size: 15,
                                          ),
                                          label: Text(
                                            shareChannels[i].portalCta!,
                                          ),
                                        ),
                                    ],
                                  ),
                                  if (listing.published) ...[
                                    const SizedBox(height: 6),
                                    Builder(
                                      builder: (context) {
                                        final channel = shareChannels[i];
                                        final copyActions = <Widget>[
                                          if (channel.trackedUrl != null)
                                            OutlinedButton.icon(
                                              onPressed: () => _copy(
                                                channel.trackedUrl!,
                                                channel.key == 'cobroke'
                                                    ? 'Copied unbranded co-broke link'
                                                    : 'Copied ${channel.label} tracked link',
                                              ),
                                              icon: const Icon(
                                                Icons.link_outlined,
                                                size: 16,
                                              ),
                                              label: Text(
                                                t.listingCopyLink,
                                                maxLines: 1,
                                                overflow: TextOverflow.ellipsis,
                                              ),
                                            ),
                                          if (channel.portalCopy != null)
                                            OutlinedButton.icon(
                                              onPressed: () => _copyPortalText(
                                                data,
                                                channel,
                                              ),
                                              icon: const KiviloCopyIcon(
                                                size: 16,
                                              ),
                                              label: Text(
                                                t.listingCopyText,
                                                maxLines: 1,
                                                overflow: TextOverflow.ellipsis,
                                              ),
                                            ),
                                        ];
                                        final hasWhatsApp =
                                            channel.key == 'whatsapp' &&
                                            channel.trackedUrl != null;
                                        if (copyActions.isEmpty &&
                                            !hasWhatsApp) {
                                          return const SizedBox.shrink();
                                        }
                                        return Column(
                                          crossAxisAlignment:
                                              CrossAxisAlignment.stretch,
                                          children: [
                                            if (copyActions.isNotEmpty)
                                              KiviloButtonRow(
                                                spacing: 8,
                                                children: copyActions,
                                              ),
                                            if (copyActions.isNotEmpty &&
                                                hasWhatsApp)
                                              const SizedBox(height: 8),
                                            if (hasWhatsApp)
                                              OutlinedButton.icon(
                                                onPressed: () =>
                                                    _shareListingWhatsApp(
                                                      data,
                                                      channel.trackedUrl!,
                                                    ),
                                                icon: const KiviloWhatsAppIcon(
                                                  size: 16,
                                                ),
                                                label: Text(
                                                  t.whatsappLabel,
                                                  maxLines: 1,
                                                  overflow:
                                                      TextOverflow.ellipsis,
                                                ),
                                              ),
                                          ],
                                        );
                                      },
                                    ),
                                  ],
                                ],
                              ),
                            ),
                          ],
                        ],
                      ),
                    ),
                  ],
                for (final portalChannels in [
                  data.channels.where((c) => c.isPortal).toList(),
                ])
                  if (portalChannels.isNotEmpty) ...[
                    const SizedBox(height: kiviloSectionGap),
                    const KiviloSectionHeading(
                      title: 'Portal copy kit',
                      subtitle:
                          'Clean description without external links so portals do not flag your listing.',
                    ),
                    const SizedBox(height: 8),
                    Card(
                      child: Column(
                        children: [
                          for (var i = 0; i < portalChannels.length; i++) ...[
                            if (i > 0) const Divider(height: 1),
                            Padding(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 12,
                                vertical: 10,
                              ),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.stretch,
                                children: [
                                  Row(
                                    children: [
                                      Expanded(
                                        child: Text(
                                          portalChannels[i].label,
                                          style: text.titleSmall,
                                        ),
                                      ),
                                      if (portalChannels[i].portalUrl != null &&
                                          portalChannels[i].portalCta != null)
                                        TextButton.icon(
                                          onPressed: () => _openExternal(
                                            portalChannels[i].portalUrl!,
                                          ),
                                          icon: const Icon(
                                            Icons.open_in_new,
                                            size: 15,
                                          ),
                                          label: Text(
                                            portalChannels[i].portalCta!,
                                          ),
                                        ),
                                    ],
                                  ),
                                  if (portalChannels[i].portalCopy != null) ...[
                                    const SizedBox(height: 6),
                                    OutlinedButton.icon(
                                      onPressed: () => _copyPortalText(
                                        data,
                                        portalChannels[i],
                                      ),
                                      icon: const KiviloCopyIcon(size: 16),
                                      label: const Text(
                                        'Copy clean text',
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                      ),
                                    ),
                                  ],
                                ],
                              ),
                            ),
                          ],
                        ],
                      ),
                    ),
                  ],
              ],
              if (data.floorPlans.isNotEmpty || data.canEditFloorPlans) ...[
                const SizedBox(height: kiviloSectionGap),
                KiviloSectionHeading(
                  title: t.floorPlansTitle,
                  subtitle: data.floorPlans.isNotEmpty
                      ? t.floorPlanIncludedOnListing
                      : null,
                ),
                const SizedBox(height: kiviloHeadingGap),
                FloorPlanMapWidget(
                  propertyId: widget.propertyId,
                  floorPlans: data.floorPlans,
                  canEdit: data.canEditFloorPlans,
                  api: widget.api,
                  compactEmpty: true,
                  onFloorPlansChanged: (_) async {
                    await _refresh();
                  },
                ),
                for (final imagePlan in [
                  data.floorPlans.where((p) => !p.isPdf).firstOrNull,
                ])
                  if (imagePlan != null) ...[
                    const SizedBox(height: kiviloButtonGap),
                    KiviloButtonRow(
                      stackBelowWidth: 300,
                      children: [
                        OutlinedButton.icon(
                          onPressed: _exportingFloorPlan
                              ? null
                              : () => _shareFloorPlan(data, imagePlan),
                          icon: const Icon(Icons.share_outlined, size: 18),
                          label: Text(
                            t.shareFloorPlan,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                        OutlinedButton.icon(
                          onPressed: _exportingFloorPlan
                              ? null
                              : () => _saveFloorPlanToPhotos(data, imagePlan),
                          icon: const Icon(Icons.photo_outlined, size: 18),
                          label: Text(
                            t.saveFloorPlanToPhotos,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                      ],
                    ),
                  ],
              ],
              const SizedBox(height: kiviloSectionGap),
              const KiviloSectionHeading(title: 'Listing details'),
              const SizedBox(height: 10),
              KiviloSegmentedControl<String>(
                value: _listingType,
                options: const [
                  KiviloSegmentOption(value: 'RENT', label: 'For Rent'),
                  KiviloSegmentOption(value: 'SALE', label: 'For Sale'),
                ],
                onChanged: (v) {
                  if (v != null) setState(() => _listingType = v);
                },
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
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(
                    child: TextField(
                      controller: _beds,
                      keyboardType: TextInputType.number,
                      onChanged: (_) {
                        if (_bedsError != null) {
                          setState(() => _bedsError = null);
                        }
                      },
                      decoration: InputDecoration(
                        labelText: 'Beds',
                        errorText: _bedsError,
                        errorMaxLines: 2,
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: TextField(
                      controller: _baths,
                      keyboardType: TextInputType.number,
                      onChanged: (_) {
                        if (_bathsError != null) {
                          setState(() => _bathsError = null);
                        }
                      },
                      decoration: InputDecoration(
                        labelText: 'Baths',
                        errorText: _bathsError,
                        errorMaxLines: 2,
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: TextField(
                      controller: _sqft,
                      keyboardType: TextInputType.number,
                      onChanged: (_) {
                        if (_sqftError != null) {
                          setState(() => _sqftError = null);
                        }
                      },
                      decoration: InputDecoration(
                        labelText: 'Sqft',
                        errorText: _sqftError,
                        errorMaxLines: 2,
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 12),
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
                      showCheckmark: true,
                      checkmarkColor: dark ? kivilo.pillActiveFg : kivilo.ink,
                      onSelected: (selected) => setState(
                        () => _furnishing = selected ? value : null,
                      ),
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
              const SizedBox(height: 10),
              TextField(
                controller: _whatsapp,
                keyboardType: TextInputType.phone,
                decoration: const InputDecoration(
                  labelText: 'WhatsApp / contact number',
                  hintText: '+65 9123 4567',
                ),
              ),
              const SizedBox(height: 8),
              OutlinedButton.icon(
                onPressed: _generating || _saving ? null : _generateCopy,
                icon: const Icon(Icons.description_outlined, size: 18),
                label: Text(
                  _generating
                      ? (data.country == 'SG'
                            ? 'Checking OneMap and MOE data...'
                            : 'Drafting listing description...')
                      : (data.country == 'SG'
                            ? 'Generate verified description (free)'
                            : 'Generate listing description (free)'),
                ),
              ),
              const SizedBox(height: 4),
              Text(
                data.country == 'SG'
                    ? 'Verified via OneMap and MOE data. Free: 3/day, Pro: unlimited.'
                    : 'Free: 3/day, Pro: unlimited.',
                style: text.labelSmall?.copyWith(color: kivilo.inkSecondary),
              ),
              if (_verificationNote != null) ...[
                const SizedBox(height: 8),
                KiviloNotice(
                  tone: KiviloTone.warning,
                  child: Text(_verificationNote!),
                ),
              ],
              const SizedBox(height: 8),
              TextField(
                controller: _description,
                minLines: 4,
                maxLines: 8,
                style: text.bodyLarge?.copyWith(height: 1.5),
                decoration: const InputDecoration(
                  labelText: 'Highlights & description',
                  hintText: 'High floor, 5 min to MRT, unblocked view...',
                ),
              ),
              const SizedBox(height: 8),
              InkWell(
                borderRadius: BorderRadius.circular(10),
                onTap: () =>
                    setState(() => _showAgentDetails = !_showAgentDetails),
                child: Padding(
                  padding: const EdgeInsets.symmetric(vertical: 8),
                  child: Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text('Agent details', style: text.titleSmall),
                            if (!_showAgentDetails &&
                                _agentName.text.trim().isNotEmpty)
                              Text(
                                [
                                  _agentName.text.trim(),
                                  if (_agentCea.text.trim().isNotEmpty)
                                    _agentCea.text.trim(),
                                  if (_agencyName.text.trim().isNotEmpty)
                                    _agencyName.text.trim(),
                                ].join(', '),
                                style: text.bodySmall,
                              ),
                          ],
                        ),
                      ),
                      AnimatedRotation(
                        turns: _showAgentDetails ? 0.25 : 0,
                        duration: MediaQuery.disableAnimationsOf(context)
                            ? Duration.zero
                            : const Duration(milliseconds: 150),
                        child: Icon(
                          Icons.chevron_right,
                          color: kivilo.inkSubtle,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              AnimatedSize(
                duration: MediaQuery.disableAnimationsOf(context)
                    ? Duration.zero
                    : const Duration(milliseconds: 200),
                curve: Curves.easeOutCubic,
                alignment: Alignment.topCenter,
                child: _showAgentDetails
                    ? Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          const SizedBox(height: 6),
                          Row(
                            children: [
                              Expanded(
                                child: TextField(
                                  controller: _agentName,
                                  decoration: const InputDecoration(
                                    labelText: 'Agent name',
                                  ),
                                ),
                              ),
                              const SizedBox(width: 8),
                              Expanded(
                                child: TextField(
                                  controller: _agentCea,
                                  decoration: const InputDecoration(
                                    labelText: 'CEA / REN',
                                  ),
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 10),
                          TextField(
                            controller: _agencyName,
                            decoration: const InputDecoration(
                              labelText: 'Agency name',
                            ),
                          ),
                        ],
                      )
                    : const SizedBox.shrink(),
              ),
              if (_message != null) ...[
                const SizedBox(height: 12),
                KiviloNotice(
                  tone: KiviloTone.success,
                  child: Text(_message!),
                ),
              ],
              const SizedBox(height: 14),
              FilledButton.icon(
                onPressed: _saving ? null : () => _save(data, publish: true),
                icon: const Icon(Icons.publish_outlined, size: 18),
                label: Text(
                  _saving
                      ? 'Saving...'
                      : listing.published
                      ? 'Save & update listing'
                      : 'Publish listing',
                ),
              ),
              const SizedBox(height: 8),
              if (listing.published)
                TextButton(
                  onPressed: _saving ? null : () => _save(data, publish: false),
                  child: const Text('Unpublish listing'),
                )
              else
                OutlinedButton(
                  onPressed: _saving ? null : () => _save(data, publish: false),
                  child: const Text('Save draft'),
                ),
            ],
          ),
        );
      },
    );
  }
}

class _StatBox extends StatelessWidget {
  const _StatBox({
    required this.label,
    required this.value,
    this.sub,
    this.highlight = false,
  });

  final String label;
  final String value;
  final String? sub;
  final bool highlight;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: highlight ? kivilo.roseBlush : kivilo.surface,
        borderRadius: BorderRadius.circular(14),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            label,
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: text.labelSmall?.copyWith(
              color: highlight ? kivilo.accent : kivilo.inkSecondary,
              fontWeight: FontWeight.w600,
            ),
          ),
          const SizedBox(height: 2),
          Wrap(
            crossAxisAlignment: WrapCrossAlignment.end,
            spacing: 6,
            runSpacing: 2,
            children: [
              Text(
                value,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: text.titleLarge?.copyWith(
                  color: highlight ? kivilo.accent : kivilo.ink,
                  fontWeight: FontWeight.w800,
                  fontFeatures: const [FontFeature.tabularFigures()],
                ),
              ),
              if (sub != null)
                Padding(
                  padding: const EdgeInsets.only(bottom: 2),
                  child: Text(
                    sub!,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: text.labelSmall?.copyWith(
                      color: kivilo.inkSecondary,
                      fontFeatures: const [FontFeature.tabularFigures()],
                    ),
                  ),
                ),
            ],
          ),
        ],
      ),
    );
  }
}

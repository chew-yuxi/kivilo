import 'package:flutter/material.dart';

import '../models/listing.dart';
import '../services/api.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_format.dart';
import '../ui/kivilo_theme.dart';

enum CampaignKickoffOutcome {
  skipped,
  savedContinuePhotos,
  savedOpenListing,
}

Future<CampaignKickoffOutcome?> showCampaignCopyKickoffDrawer(
  BuildContext context, {
  required String propertyId,
  required String propertyAddress,
  required String country,
  required Api api,
  String initialListingType = 'RENT',
  int? initialAskingPrice,
  VoidCallback? onDraftSaved,
}) => showKiviloDrawer<CampaignKickoffOutcome>(
  context: context,
  builder: (_) => CampaignCopyKickoffSheet(
    propertyId: propertyId,
    propertyAddress: propertyAddress,
    country: country,
    api: api,
    initialListingType: initialListingType,
    initialAskingPrice: initialAskingPrice,
    onDraftSaved: onDraftSaved,
  ),
);

/// Dynamic 2-stage kickoff tray shown when an agent starts a fresh marketing
/// campaign so verified MRT/school listing copy can be drafted immediately.
class CampaignCopyKickoffSheet extends StatefulWidget {
  const CampaignCopyKickoffSheet({
    super.key,
    required this.propertyId,
    required this.propertyAddress,
    required this.country,
    required this.api,
    this.initialListingType = 'RENT',
    this.initialAskingPrice,
    this.onDraftSaved,
  });

  final String propertyId;
  final String propertyAddress;
  final String country;
  final Api api;
  final String initialListingType;
  final int? initialAskingPrice;
  final VoidCallback? onDraftSaved;

  @override
  State<CampaignCopyKickoffSheet> createState() =>
      _CampaignCopyKickoffSheetState();
}

class _CampaignCopyKickoffSheetState extends State<CampaignCopyKickoffSheet> {
  late String _listingType =
      widget.initialListingType == 'SALE' ? 'SALE' : 'RENT';
  late final TextEditingController _price = TextEditingController(
    text: widget.initialAskingPrice?.toString() ?? '',
  );
  final TextEditingController _highlights = TextEditingController();

  bool _generating = false;
  String? _error;
  String? _priceError;
  GeneratedListingCopyResult? _result;

  @override
  void dispose() {
    _price.dispose();
    _highlights.dispose();
    super.dispose();
  }

  int? _parseAskingPrice() {
    final raw = _price.text.trim();
    if (raw.isEmpty) {
      setState(() => _priceError = null);
      return null;
    }
    var cleaned = raw.replaceAll(RegExp(r'[\s,]'), '');
    cleaned = cleaned.replaceFirst(
      RegExp(r'^(?:s\$|rm|\$)', caseSensitive: false),
      '',
    );
    final parsed = int.tryParse(cleaned);
    if (parsed == null || parsed <= 0 || parsed > 500000000) {
      setState(() => _priceError = 'Enter a whole number above 0');
      return -1;
    }
    setState(() => _priceError = null);
    return parsed;
  }

  Future<void> _generate() async {
    if (_generating) return;
    final parsedPrice = _parseAskingPrice();
    if (parsedPrice == -1) return;

    FocusManager.instance.primaryFocus?.unfocus();
    setState(() {
      _generating = true;
      _error = null;
    });

    try {
      final result = await widget.api.generateListingCopy(widget.propertyId, {
        'listingType': _listingType,
        'askingPrice': parsedPrice,
        'highlights': _highlights.text.trim().isEmpty
            ? null
            : _highlights.text.trim(),
        'saveDraft': true,
      });
      if (!mounted) return;
      setState(() => _result = result);
      widget.onDraftSaved?.call();
    } catch (error) {
      if (!mounted) return;
      setState(() => _error = plainError(error));
    } finally {
      if (mounted) setState(() => _generating = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final symbol = currencySymbol(currencyFor(widget.country));
    final result = _result;

    return PopScope(
      canPop: !_generating,
      child: SafeArea(
        top: false,
        child: Padding(
          padding: EdgeInsets.fromLTRB(
            20,
            4,
            20,
            20 + MediaQuery.viewInsetsOf(context).bottom,
          ),
          child: SingleChildScrollView(
            child: AnimatedSize(
              duration: MediaQuery.disableAnimationsOf(context)
                  ? Duration.zero
                  : const Duration(milliseconds: 220),
              curve: Curves.easeOutCubic,
              alignment: Alignment.topCenter,
              child: result == null
                  ? _buildStageOne(context, kivilo, text, symbol)
                  : _buildStageTwo(context, kivilo, text, result),
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildStageOne(
    BuildContext context,
    KiviloPalette kivilo,
    TextTheme text,
    String symbol,
  ) {
    final isSg = widget.country == 'SG';
    return Column(
      mainAxisSize: MainAxisSize.min,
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
                    'Draft your listing description?',
                    style: text.titleLarge,
                  ),
                  const SizedBox(height: 4),
                  Text(
                    widget.propertyAddress,
                    style: text.labelLarge?.copyWith(color: kivilo.ink),
                  ),
                ],
              ),
            ),
            IconButton(
              tooltip: 'Close',
              onPressed: _generating
                  ? null
                  : () => Navigator.of(
                      context,
                    ).pop(CampaignKickoffOutcome.skipped),
              icon: const Icon(Icons.close, size: 20),
            ),
          ],
        ),
        const SizedBox(height: 8),
        Text(
          isSg
              ? 'Pull verified nearby MRT walk times, 1 km schools, malls and amenities from official Singapore map data. Free: 3/day (0 staging credits), Pro: unlimited.'
              : 'Draft a crisp headline and description from your unit details and highlights. Free: 3/day (0 staging credits), Pro: unlimited.',
          style: text.bodyMedium?.copyWith(color: kivilo.inkSecondary),
        ),
        const SizedBox(height: 16),
        KiviloSegmentedControl<String>(
          value: _listingType,
          options: const [
            KiviloSegmentOption(value: 'RENT', label: 'For Rent'),
            KiviloSegmentOption(value: 'SALE', label: 'For Sale'),
          ],
          onChanged: (value) {
            if (!_generating && value != null) {
              setState(() => _listingType = value);
            }
          },
        ),
        const SizedBox(height: 12),
        TextField(
          controller: _price,
          enabled: !_generating,
          keyboardType: TextInputType.number,
          onChanged: (_) {
            if (_priceError != null) setState(() => _priceError = null);
          },
          decoration: InputDecoration(
            labelText: 'Asking price ($symbol, optional)',
            hintText: _listingType == 'RENT' ? '6800' : '2400000',
            errorText: _priceError,
          ),
        ),
        const SizedBox(height: 10),
        TextField(
          controller: _highlights,
          enabled: !_generating,
          maxLines: 2,
          maxLength: 4000,
          decoration: const InputDecoration(
            labelText: 'Key highlights (optional)',
            hintText: 'High floor, unblocked view, newly renovated',
            counterText: '',
          ),
        ),
        if (_error != null) ...[
          const SizedBox(height: 12),
          KiviloNotice(tone: KiviloTone.error, child: Text(_error!)),
        ],
        const SizedBox(height: 18),
        FilledButton.icon(
          onPressed: _generating ? null : _generate,
          icon: const Icon(Icons.description_outlined, size: 18),
          label: Text(
            _generating
                ? (isSg
                      ? 'Checking OneMap & drafting copy...'
                      : 'Drafting listing copy...')
                : 'Generate listing copy',
          ),
        ),
        const SizedBox(height: 6),
        TextButton(
          onPressed: _generating
              ? null
              : () => Navigator.of(context).pop(CampaignKickoffOutcome.skipped),
          child: const Text('Skip for now'),
        ),
      ],
    );
  }

  Widget _buildStageTwo(
    BuildContext context,
    KiviloPalette kivilo,
    TextTheme text,
    GeneratedListingCopyResult result,
  ) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            Expanded(
              child: Text('Listing draft saved', style: text.titleLarge),
            ),
            IconButton(
              tooltip: 'Close',
              onPressed: () => Navigator.of(
                context,
              ).pop(CampaignKickoffOutcome.savedContinuePhotos),
              icon: const Icon(Icons.close, size: 20),
            ),
          ],
        ),
        const SizedBox(height: 8),
        if (result.verified)
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
            decoration: BoxDecoration(
              color: kivilo.greenSoft,
              borderRadius: BorderRadius.circular(12),
            ),
            child: Row(
              children: [
                Icon(Icons.check_circle, size: 18, color: kivilo.green),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'Verified with OneMap & MOE data',
                    style: text.labelLarge?.copyWith(color: kivilo.green),
                  ),
                ),
              ],
            ),
          )
        else if (result.verificationNote != null)
          KiviloNotice(
            tone: KiviloTone.warning,
            child: Text(result.verificationNote!),
          ),
        const SizedBox(height: 12),
        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: Theme.of(context).brightness == Brightness.dark
                ? kivilo.surfaceRaised
                : kivilo.surface,
            borderRadius: BorderRadius.circular(16),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                result.headline,
                style: text.titleMedium?.copyWith(fontWeight: FontWeight.w600),
              ),
              if (result.mrt.isNotEmpty) ...[
                const SizedBox(height: 8),
                Text(
                  'MRT: ${result.mrt.first}',
                  style: text.bodyMedium?.copyWith(
                    color: kivilo.ink,
                    fontWeight: FontWeight.w500,
                  ),
                ),
              ],
              if (result.schools.isNotEmpty) ...[
                const SizedBox(height: 4),
                Text(
                  'Schools: ${result.schools.take(2).join(', ')}',
                  style: text.bodyMedium?.copyWith(color: kivilo.inkSecondary),
                ),
              ],
              const SizedBox(height: 12),
              ConstrainedBox(
                constraints: BoxConstraints(
                  maxHeight: (MediaQuery.sizeOf(context).height * 0.25).clamp(
                    130.0,
                    260.0,
                  ),
                ),
                child: SingleChildScrollView(
                  child: Text(
                    result.description,
                    style: text.bodyLarge?.copyWith(
                      color: kivilo.ink,
                      height: 1.5,
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 16),
        FilledButton.icon(
          onPressed: () => Navigator.of(
            context,
          ).pop(CampaignKickoffOutcome.savedContinuePhotos),
          icon: const Icon(Icons.add_photo_alternate_outlined, size: 18),
          label: const Text('Add & stage photos'),
        ),
        const SizedBox(height: 8),
        OutlinedButton.icon(
          onPressed: () => Navigator.of(
            context,
          ).pop(CampaignKickoffOutcome.savedOpenListing),
          icon: const Icon(Icons.chevron_right, size: 18),
          label: const Text('Edit listing & publish'),
        ),
      ],
    );
  }
}

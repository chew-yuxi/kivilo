import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';

import '../models/listing.dart';
import '../services/api.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_layout.dart';
import '../ui/kivilo_theme.dart';

/// Embedded "Listing & Blast" tab inside MarketingPhotosScreen.
/// Lets agents publish a trackable public listing link, copy channel-tagged links
/// & portal copy for PropertyGuru/99.co/PropNex/EdgeProp/WhatsApp, open their
/// signed-in portal accounts, and track views/clicks/enquiries by channel.
class ListingBlastSection extends StatefulWidget {
  const ListingBlastSection({
    super.key,
    required this.propertyId,
    required this.api,
  });

  final String propertyId;
  final Api api;

  @override
  State<ListingBlastSection> createState() => _ListingBlastSectionState();
}

class _ListingBlastSectionState extends State<ListingBlastSection> {
  late Loading<PropertyListingWorkspace> _loading = widget.api.load(
    () => widget.api.propertyListing(widget.propertyId),
    retainKey: 'listing:${widget.propertyId}',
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

  bool _hydrated = false;
  String _listingType = 'RENT';
  String? _furnishing;
  bool _saving = false;
  bool _generating = false;
  bool _showAgentDetails = false;
  String? _message;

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

  void _hydrate(PropertyListingWorkspace data) {
    if (_hydrated) return;
    _hydrated = true;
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
  }

  Future<void> _refresh() async {
    final next = widget.api.load(
      () => widget.api.propertyListing(widget.propertyId),
      savedFirst: false,
      retainKey: 'listing:${widget.propertyId}',
    );
    setState(() => _loading = next);
    await next.fresh;
  }

  Future<void> _save(PropertyListingWorkspace current, {required bool publish}) async {
    setState(() {
      _saving = true;
      _message = null;
    });
    try {
      await widget.api.savePropertyListing(widget.propertyId, {
        'published': publish,
        'listingType': _listingType,
        'title': _title.text.trim().isEmpty
            ? current.propertyAddress
            : _title.text.trim(),
        'askingPrice': int.tryParse(_price.text.trim()),
        'bedrooms': int.tryParse(_beds.text.trim()),
        'bathrooms': int.tryParse(_baths.text.trim()),
        'areaSqft': int.tryParse(_sqft.text.trim()),
        'furnishing': _furnishing,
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
      await _refresh();
      if (mounted) {
        setState(
          () => _message = publish
              ? 'Listing is live and ready to blast.'
              : 'Listing saved as draft.',
        );
      }
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(plainError(error))),
        );
      }
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _generateCopy() async {
    if (_generating || _saving) return;
    setState(() {
      _generating = true;
      _message = null;
    });
    try {
      final result = await widget.api.generateListingCopy(widget.propertyId, {
        'listingType': _listingType,
        'askingPrice': int.tryParse(_price.text.trim()),
        'bedrooms': int.tryParse(_beds.text.trim()),
        'bathrooms': int.tryParse(_baths.text.trim()),
        'areaSqft': int.tryParse(_sqft.text.trim()),
        'furnishing': _furnishing,
        'highlights': _description.text.trim().isEmpty
            ? null
            : _description.text.trim(),
      });
      if (!mounted) return;
      if (result.headline.isNotEmpty) _title.text = result.headline;
      if (result.description.isNotEmpty) _description.text = result.description;
      setState(
        () => _message =
            'Drafted description with nearby MRT, schools and amenities. Review before publishing.',
      );
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(plainError(error))));
      }
    } finally {
      if (mounted) setState(() => _generating = false);
    }
  }

  Future<void> _copy(String text, String toast) async {
    await Clipboard.setData(ClipboardData(text: text));
    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(toast)));
    }
  }

  Future<void> _openExternal(String rawUrl) async {
    final uri = Uri.tryParse(rawUrl);
    if (uri == null) return;
    await launchUrl(uri, mode: LaunchMode.externalApplication);
  }

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return StreamBuilder<PropertyListingWorkspace>(
      stream: _loading.stream,
      builder: (context, snapshot) {
        if (snapshot.hasError) {
          return KiviloMessage(
            icon: Icons.cloud_off_outlined,
            title: 'Could not load listing settings',
            body: plainError(snapshot.error!),
            actionLabel: 'Try again',
            onAction: _refresh,
          );
        }
        if (!snapshot.hasData) {
          return const Center(child: CircularProgressIndicator());
        }
        final data = snapshot.data!;
        _hydrate(data);
        final listing = data.listing;
        final stats = data.analytics;

        return RefreshIndicator(
          onRefresh: _refresh,
          child: ListView(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: kiviloScreenPadding,
            children: [
              Row(
                children: [
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 10,
                      vertical: 4,
                    ),
                    decoration: BoxDecoration(
                      color: listing.published
                          ? KiviloColors.greenSoft
                          : KiviloColors.canvas,
                      borderRadius: BorderRadius.circular(99),
                    ),
                    child: Text(
                      listing.published ? 'Published' : 'Draft',
                      style: text.labelMedium?.copyWith(
                        color: listing.published
                            ? KiviloColors.green
                            : KiviloColors.muted,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                  const Spacer(),
                  if (listing.published && listing.publicUrl != null)
                    TextButton.icon(
                      onPressed: () => _openExternal(listing.publicUrl!),
                      icon: const Icon(Icons.visibility_outlined, size: 16),
                      label: const Text('Preview'),
                    ),
                ],
              ),
              if (listing.slug != null) ...[
                const SizedBox(height: 16),
                const KiviloSectionHeading(title: 'Analytics'),
                const SizedBox(height: 8),
                GridView.count(
                  crossAxisCount: 2,
                  shrinkWrap: true,
                  physics: const NeverScrollableScrollPhysics(),
                  mainAxisSpacing: 8,
                  crossAxisSpacing: 8,
                  childAspectRatio: 2.1,
                  children: [
                    _StatBox(
                      label: 'Views',
                      value: '${stats.totalViews}',
                      sub: '${stats.uniqueVisitors} unique',
                    ),
                    _StatBox(
                      label: 'Enquiries',
                      value: '${stats.enquiriesCount}',
                      highlight: true,
                    ),
                    _StatBox(
                      label: 'WhatsApp & Calls',
                      value: '${stats.whatsappClicks + stats.callClicks}',
                    ),
                    _StatBox(
                      label: 'Photo clicks',
                      value: '${stats.photoClicks}',
                    ),
                  ],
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
                              '${stats.bySource[i].views} views · ${stats.bySource[i].uniqueVisitors} unique · ${stats.bySource[i].whatsappClicks + stats.bySource[i].callClicks} taps',
                            ),
                            trailing: Text(
                              '${stats.bySource[i].enquiries} leads',
                              style: text.labelMedium?.copyWith(
                                color: KiviloColors.pinkDark,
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
                              '${data.enquiries[i].name} · ${data.enquiries[i].contact}',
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
                const SizedBox(height: kiviloSectionGap),
                const KiviloSectionHeading(
                  title: 'Portal blast kit',
                  subtitle:
                      'Copy a tracked link or listing text, then post on your portal.',
                ),
                const SizedBox(height: 8),
                Card(
                  child: Column(
                    children: [
                      for (var i = 0; i < data.channels.length; i++) ...[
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
                                      data.channels[i].label,
                                      style: text.titleSmall,
                                    ),
                                  ),
                                  if (data.channels[i].portalUrl != null &&
                                      data.channels[i].portalCta != null)
                                    TextButton.icon(
                                      onPressed: () => _openExternal(
                                        data.channels[i].portalUrl!,
                                      ),
                                      icon: const Icon(
                                        Icons.open_in_new,
                                        size: 15,
                                      ),
                                      label: Text(data.channels[i].portalCta!),
                                    ),
                                ],
                              ),
                              const SizedBox(height: 6),
                              Wrap(
                                spacing: 8,
                                runSpacing: 6,
                                children: [
                                  if (data.channels[i].trackedUrl != null)
                                    OutlinedButton.icon(
                                      onPressed: () => _copy(
                                        data.channels[i].trackedUrl!,
                                        'Copied ${data.channels[i].label} tracked link',
                                      ),
                                      icon: const Icon(
                                        Icons.link_outlined,
                                        size: 16,
                                      ),
                                      label: const Text('Copy link'),
                                    ),
                                  if (data.channels[i].portalCopy != null)
                                    OutlinedButton.icon(
                                      onPressed: () => _copy(
                                        data.channels[i].portalCopy!,
                                        'Copied ${data.channels[i].label} listing text',
                                      ),
                                      icon: const Icon(
                                        Icons.share_outlined,
                                        size: 16,
                                      ),
                                      label: const Text('Copy text'),
                                    ),
                                ],
                              ),
                            ],
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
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
                decoration: InputDecoration(
                  labelText: 'Asking price (${data.currency})',
                  hintText: _listingType == 'RENT' ? '6800' : '2400000',
                ),
              ),
              const SizedBox(height: 10),
              Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: _beds,
                      keyboardType: TextInputType.number,
                      decoration: const InputDecoration(labelText: 'Beds'),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: TextField(
                      controller: _baths,
                      keyboardType: TextInputType.number,
                      decoration: const InputDecoration(labelText: 'Baths'),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: TextField(
                      controller: _sqft,
                      keyboardType: TextInputType.number,
                      decoration: const InputDecoration(labelText: 'Sqft'),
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
                      onSelected: (selected) => setState(
                        () => _furnishing = selected ? value : null,
                      ),
                    ),
                ],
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
              const SizedBox(height: 10),
              OutlinedButton.icon(
                onPressed: _generating || _saving ? null : _generateCopy,
                icon: const Icon(Icons.description_outlined, size: 18),
                label: Text(
                  _generating
                      ? 'Finding nearby MRT, schools & amenities...'
                      : 'Generate description & nearby amenities',
                ),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: _description,
                maxLines: 6,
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
                                ].join(' · '),
                                style: text.bodySmall,
                              ),
                          ],
                        ),
                      ),
                      AnimatedRotation(
                        turns: _showAgentDetails ? 0.25 : 0,
                        duration: const Duration(milliseconds: 150),
                        child: const Icon(
                          Icons.chevron_right,
                          color: KiviloColors.muted,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              if (_showAgentDetails) ...[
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
                  decoration: const InputDecoration(labelText: 'Agency name'),
                ),
              ],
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
    final text = Theme.of(context).textTheme;
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: highlight ? KiviloColors.pinkSoft : KiviloColors.canvas,
        borderRadius: BorderRadius.circular(12),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Text(
            label,
            style: text.labelSmall?.copyWith(
              color: highlight ? KiviloColors.pinkDark : KiviloColors.muted,
            ),
          ),
          const SizedBox(height: 2),
          Row(
            crossAxisAlignment: CrossAxisAlignment.baseline,
            textBaseline: TextBaseline.alphabetic,
            children: [
              Text(
                value,
                style: text.titleLarge?.copyWith(
                  color: highlight ? KiviloColors.pinkDark : KiviloColors.ink,
                  fontWeight: FontWeight.w700,
                ),
              ),
              if (sub != null) ...[
                const SizedBox(width: 6),
                Text(sub!, style: text.labelSmall),
              ],
            ],
          ),
        ],
      ),
    );
  }
}

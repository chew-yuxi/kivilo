import '../l10n/l10n.dart';
import 'package:flutter/material.dart';

import '../models/property_work.dart';
import '../services/api.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_format.dart';
import '../ui/kivilo_layout.dart';
import '../ui/kivilo_skeleton.dart';
import '../ui/kivilo_theme.dart';

/// Chooses a property for a new tenancy: those whose tenancies this account manages.
/// Pops the chosen [StartableProperty]. The server rechecks the same rule on create.
class PropertyPickerScreen extends StatefulWidget {
  const PropertyPickerScreen({super.key, required this.api});
  final Api api;

  @override
  State<PropertyPickerScreen> createState() => _PropertyPickerScreenState();
}

class _PropertyPickerScreenState extends State<PropertyPickerScreen> {
  late Loading<List<StartableProperty>> _loading = widget.api.load(
    widget.api.startableProperties,
    retainKey: 'startable-properties',
  );
  final _search = TextEditingController();

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  void _retry() => setState(
    () => _loading = widget.api.load(
      widget.api.startableProperties,
      savedFirst: false,
      retainKey: 'startable-properties',
    ),
  );

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: Text(t.chooseAProperty)),
    body: KiviloContent(
      maxWidth: 720,
      child: StreamBuilder<List<StartableProperty>>(
        initialData: _loading.latest,
        stream: _loading.stream,
        builder: (context, snapshot) {
          final refusal =
              snapshot.hasError &&
              snapshot.error is ApiFailure &&
              const {401, 403, 404}.contains(
                (snapshot.error as ApiFailure).statusCode,
              );
          if (snapshot.hasError && (!snapshot.hasData || refusal)) {
            return KiviloMessage(
              icon: Icons.cloud_off_outlined,
              title: t.couldNotLoadYourProperties,
              body: plainError(snapshot.error!),
              actionLabel: 'Try again',
              onAction: _retry,
            );
          }
          if (!snapshot.hasData) {
            return const KiviloListSkeleton(rows: 4);
          }
          final all = snapshot.data!;
          if (all.isEmpty) {
            return KiviloMessage(
              icon: Icons.home_outlined,
              title: t.homeNoProperties,
              body:
                  'Properties you manage appear here once they have a tenancy.',
              actionLabel: 'Back to form',
              onAction: () => Navigator.maybePop(context),
            );
          }
          final query = _search.text.trim().toLowerCase();
          final shown = all
              .where(
                (property) =>
                    query.isEmpty ||
                    property.address.toLowerCase().contains(query) ||
                    property.lastTenant.toLowerCase().contains(query),
              )
              .toList();
          final text = Theme.of(context).textTheme;
          return ListView(
            padding: kiviloScreenPadding,
            children: [
              TextField(
                controller: _search,
                decoration: InputDecoration(
                  labelText: t.search,
                  hintText: t.addressPostalCodeOrLastTenant,
                  suffixIcon: _search.text.isEmpty
                      ? null
                      : IconButton(
                          tooltip: 'Clear search',
                          onPressed: () => setState(_search.clear),
                          icon: const Icon(Icons.close),
                        ),
                ),
                onChanged: (_) => setState(() {}),
              ),
              const SizedBox(height: 16),
              if (shown.isEmpty)
                Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(t.noPropertyMatches, style: text.bodyMedium),
                    const SizedBox(height: 8),
                    TextButton(
                      style: kiviloTertiaryStyle(context),
                      onPressed: () => setState(_search.clear),
                      child: const Text('Clear search'),
                    ),
                  ],
                )
              else
                Card(
                  clipBehavior: Clip.antiAlias,
                  child: Column(
                    children: [
                      for (final (index, property) in shown.indexed) ...[
                        if (index > 0) const Divider(height: 1),
                        ListTile(
                          contentPadding: const EdgeInsets.symmetric(
                            horizontal: 16,
                            vertical: 6,
                          ),
                          title: Text(property.address),
                          subtitle: Text(
                            [
                              if (property.lastTenant.isNotEmpty)
                                t.previousTenantName(property.lastTenant),
                              if (DateTime.tryParse(property.lastEndDate) !=
                                  null)
                                'until ${calendarDate(property.lastEndDate)}',
                              if (property.lastTenant.isEmpty &&
                                  DateTime.tryParse(property.lastEndDate) ==
                                      null)
                                'No prior tenancy',
                              property.agencyName ?? t.workNoTeam,
                            ].join(', '),
                          ),
                          trailing: Icon(
                            Icons.chevron_right,
                            color: context.kivilo.inkSubtle,
                          ),
                          onTap: () => Navigator.pop(context, property),
                        ),
                      ],
                    ],
                  ),
                ),
            ],
          );
        },
      ),
    ),
  );
}

import '../l10n/l10n.dart';
import 'package:flutter/material.dart';

import '../models/property_work.dart';
import '../services/api.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_layout.dart';
import '../ui/kivilo_skeleton.dart';
import '../ui/kivilo_theme.dart';

/// Chooses a landlord or tenant this account already works with, to fill New
/// check-in's fields. Pops the chosen [Contact]; the fields stay editable.
class ContactPickerScreen extends StatefulWidget {
  const ContactPickerScreen({super.key, required this.api, required this.role});
  final Api api;

  /// LANDLORD or TENANT: people seen in that role are listed first.
  final String role;

  @override
  State<ContactPickerScreen> createState() => _ContactPickerScreenState();
}

class _ContactPickerScreenState extends State<ContactPickerScreen> {
  late Loading<List<Contact>> _loading = widget.api.load(
    widget.api.contacts,
    retainKey: 'contacts',
  );
  final _search = TextEditingController();

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  static const _roleNames = {'LANDLORD': 'Landlord', 'TENANT': 'Tenant'};

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: Text(
        widget.role == 'LANDLORD' ? t.chooseTheLandlord : t.chooseTheTenant,
      ),
    ),
    body: KiviloContent(
      maxWidth: 720,
      child: StreamBuilder<List<Contact>>(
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
              title: t.couldNotLoadYourContacts,
              body: plainError(snapshot.error!),
              actionLabel: 'Try again',
              onAction: () => setState(
                () => _loading = widget.api.load(
                  widget.api.contacts,
                  savedFirst: false,
                  retainKey: 'contacts',
                ),
              ),
            );
          }
          if (!snapshot.hasData) {
            return const KiviloListSkeleton(rows: 4);
          }
          if (snapshot.data!.isEmpty) {
            return KiviloMessage(
              icon: Icons.person_outline,
              title: t.noContactsYet,
              body: 'Landlords and tenants on your properties appear here.',
              actionLabel: 'Back to form',
              onAction: () => Navigator.maybePop(context),
            );
          }
          final query = _search.text.trim().toLowerCase();
          final shown =
              [
                    ...snapshot.data!.where(
                      (c) => c.roles.contains(widget.role),
                    ),
                    ...snapshot.data!.where(
                      (c) => !c.roles.contains(widget.role),
                    ),
                  ]
                  .where(
                    (contact) =>
                        query.isEmpty ||
                        contact.name.toLowerCase().contains(query) ||
                        (contact.email?.toLowerCase().contains(query) ?? false),
                  )
                  .toList();
          return ListView(
            padding: kiviloScreenPadding,
            children: [
              TextField(
                controller: _search,
                decoration: InputDecoration(
                  labelText: t.search,
                  hintText: t.nameOrEmail,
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
                    Text(
                      t.noContactMatches,
                      style: Theme.of(context).textTheme.bodyMedium,
                    ),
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
                      for (final (index, contact) in shown.indexed) ...[
                        if (index > 0) const Divider(height: 1),
                        ListTile(
                          contentPadding: const EdgeInsets.symmetric(
                            horizontal: 16,
                            vertical: 6,
                          ),
                          title: Text(contact.name),
                          subtitle: Text(
                            [
                              contact.email ?? 'No email',
                              contact.roles
                                  .map((role) => _roleNames[role] ?? role)
                                  .join(t.and),
                            ].join(', '),
                          ),
                          trailing: Icon(
                            Icons.chevron_right,
                            color: context.kivilo.inkSubtle,
                          ),
                          onTap: () => Navigator.pop(context, contact),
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

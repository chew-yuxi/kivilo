import '../l10n/l10n.dart';
import 'package:flutter/material.dart';

import '../models/maintenance.dart';
import '../services/api.dart';
import '../services/workspace.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_format.dart';
import '../ui/kivilo_layout.dart';
import '../ui/kivilo_skeleton.dart';
import '../ui/kivilo_theme.dart';
import '../ui/workspace_picker.dart';
import 'report_screen.dart';
import 'supporting_documents_screen.dart';
import 'team_screen.dart';
import 'tenancy_screen.dart';

/// The Properties tab for "Homes I own" and "Homes I rent": the tenancies where this
/// account is that party, each with its agreed report and its repairs. The server
/// filters by the party; the agent's working records never appear here.
class PartyHomesScreen extends StatefulWidget {
  const PartyHomesScreen({
    super.key,
    required this.api,
    required this.workspace,
  });
  final Api api;
  final Workspace workspace;

  @override
  State<PartyHomesScreen> createState() => _PartyHomesScreenState();
}

class _PartyHomesScreenState extends State<PartyHomesScreen> {
  Api get _api => widget.api;
  Workspace get _workspace => widget.workspace;

  /// Fixed for this screen: Home gives each party its own instance.
  late final String _party = _workspace.party!;
  late Loading<List<TenancySummary>> _loading = _api.load(
    _load,
    retainKey: 'homes:$_party',
  );

  Future<List<TenancySummary>> _load() async {
    await _workspace.refresh();
    return _api.tenancyWork(party: _party);
  }

  /// The list renders a failure itself, in place of the cards.
  Future<void> _refresh() async {
    final next = _api.load(
      _load,
      savedFirst: false,
      retainKey: 'homes:$_party',
    );
    setState(() => _loading = next);
    await next.fresh.then((_) {}, onError: (Object _) {});
  }

  Future<void> _select(String value) async {
    try {
      await _workspace.select(value);
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(plainError(error))));
      }
    }
  }

  Future<void> _teams() async {
    final selected = await Navigator.of(context).push<String>(
      MaterialPageRoute(
        builder: (_) => TeamScreen(api: _api, selectWorkspace: true),
      ),
    );
    if (selected == null || !mounted) return;
    await _workspace.refresh();
    if (mounted) await _select(selected);
  }

  Future<void> _open(Widget screen) async {
    await Navigator.of(
      context,
    ).push(MaterialPageRoute<void>(builder: (_) => screen));
    if (mounted) await _refresh();
  }

  @override
  Widget build(BuildContext context) {
    final owner = _party == 'LANDLORD';
    return Scaffold(
      appBar: ModalRoute.of(context)?.canPop == true ? AppBar() : null,
      body: SafeArea(
        bottom: false,
        child: KiviloContent(
          maxWidth: 1200,
          child: RefreshIndicator(
            onRefresh: _refresh,
            child: StreamBuilder<List<TenancySummary>>(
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
                    title: t.couldNotLoadYourHomes,
                    body: plainError(snapshot.error!),
                    actionLabel: 'Try again',
                    onAction: _refresh,
                  );
                }
                if (!snapshot.hasData) {
                  return const KiviloListSkeleton(rows: 3);
                }
                final homes = snapshot.data!;
                // Two homes a row on a tablet, as the Properties cards are.
                return LayoutBuilder(
                  builder: (context, constraints) {
                    final available =
                        constraints.maxWidth - kiviloScreenPadding.horizontal;
                    final columns = available >= 680 ? 2 : 1;
                    final cardWidth =
                        (available - (columns - 1) * 16) / columns;
                    return ListView(
                      physics: const AlwaysScrollableScrollPhysics(),
                      padding: kiviloScreenPadding,
                      children: [
                        Text(
                          owner ? t.homesIOwn : t.homesIRent,
                          style: Theme.of(context).textTheme.headlineMedium,
                        ),
                        const SizedBox(height: 4),
                        Text(
                          t.reportsYouAgreedRepairsAndThePeople,
                          style: Theme.of(context).textTheme.bodyLarge,
                        ),
                        if (_workspace.showPicker) ...[
                          const SizedBox(height: 16),
                          WorkspacePicker(
                            workspace: _workspace,
                            onChanged: _select,
                            onTeams: _teams,
                          ),
                        ],
                        if (_api.offlineCopy) ...[
                          const SizedBox(height: 16),
                          KiviloNotice(
                            tone: KiviloTone.warning,
                            child: Text(t.offlineShowingWhatWasLastLoaded),
                          ),
                        ],
                        const SizedBox(height: 16),
                        if (homes.isEmpty)
                          Card(
                            child: Padding(
                              padding: const EdgeInsets.all(24),
                              child: Column(
                                children: [
                                  Container(
                                    width: 48,
                                    height: 48,
                                    decoration: BoxDecoration(
                                      color: context.kivilo.roseBlush,
                                      borderRadius: BorderRadius.circular(14),
                                    ),
                                    alignment: Alignment.center,
                                    child: Icon(
                                      Icons.home_outlined,
                                      color: context.kivilo.accent,
                                    ),
                                  ),
                                  const SizedBox(height: 12),
                                  Text(
                                    owner
                                        ? t.noHomesWhereYouAreTheLandlord
                                        : t.noHomesWhereYouAreTheTenant,
                                    textAlign: TextAlign.center,
                                    style: Theme.of(
                                      context,
                                    ).textTheme.titleMedium,
                                  ),
                                  const SizedBox(height: 6),
                                  Text(
                                    t.reportsYouAgreedRepairsAndThePeople,
                                    textAlign: TextAlign.center,
                                    style: Theme.of(context)
                                        .textTheme
                                        .bodySmall
                                        ?.copyWith(
                                          color: context.kivilo.inkSecondary,
                                        ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                        Wrap(
                          spacing: 16,
                          runSpacing: 12,
                          children: [
                            for (final home in homes)
                              SizedBox(
                                width: cardWidth,
                                child: PartyHomeCard(
                                  tenancy: home,
                                  party: _party,
                                  api: _api,
                                  onOpen: _open,
                                ),
                              ),
                          ],
                        ),
                      ],
                    );
                  },
                );
              },
            ),
          ),
        ),
      ),
    );
  }
}

/// A landlord's or tenant's tenancy: the lease, the report they agreed, the
/// paperwork and the repairs since, each one tap away.
class PartyHomeCard extends StatelessWidget {
  const PartyHomeCard({
    super.key,
    required this.tenancy,
    required this.party,
    required this.api,
    required this.onOpen,
  });

  final TenancySummary tenancy;
  final String party;
  final Api api;
  final Future<void> Function(Widget screen) onOpen;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final owner = party == 'LANDLORD';
    final reportId = tenancy.latestReportId;
    final status = tenancy.latestReportStatus;
    final alsoAgent = tenancy.capacities.contains('AGENT');
    final shared =
        reportId != null &&
        (status == 'AWAITING_SIGNATURE' || status == 'COMPLETED');
    final report = tenancy.latestReportKind == 'CHECK_OUT'
        ? t.checkOutReport
        : t.checkInReport;

    Widget row(String title, String subtitle, Widget screen) => ListTile(
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
      title: Text(title),
      subtitle: Text(subtitle),
      trailing: Icon(Icons.chevron_right, color: kivilo.inkSubtle),
      onTap: () => onOpen(screen),
    );

    return Card(
      clipBehavior: Clip.antiAlias,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  tenancy.property,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: text.titleMedium,
                ),
                const SizedBox(height: 3),
                Text(
                  [
                    owner ? t.homeYouAreLandlord : t.homeYouAreTenant,
                    if (alsoAgent) t.andItsAgent,
                  ].join(' '),
                  style: text.bodySmall,
                ),
                const SizedBox(height: 3),
                Text(
                  owner
                      ? t.partyTenantLine(tenancy.tenant)
                      : t.partyLandlordLine(tenancy.landlord),
                  style: text.bodySmall,
                ),
                if (tenancy.startDate != null && tenancy.endDate != null) ...[
                  const SizedBox(height: 3),
                  Text(
                    t.partyLeaseRange(
                      shortDate(tenancy.startDate!),
                      shortDate(tenancy.endDate!),
                    ),
                    style: text.bodySmall,
                  ),
                ],
                if (!shared) ...[
                  const SizedBox(height: 12),
                  Text(t.homeReportPending, style: text.bodySmall),
                ],
                if (shared && tenancy.awaitingMySignature) ...[
                  const SizedBox(height: 14),
                  FilledButton(
                    onPressed: () =>
                        onOpen(ReportScreen(id: reportId, api: api)),
                    child: Text(t.homeReviewAndSign),
                  ),
                ],
              ],
            ),
          ),
          const Divider(height: 1),
          if (shared) ...[
            row(
              report,
              status == 'COMPLETED'
                  ? (tenancy.latestReportKind == 'CHECK_OUT'
                        ? t.statusCompleted
                        : t.signed)
                  : t.partyWaitingForSignatures,
              ReportScreen(id: reportId, api: api),
            ),
            const Divider(height: 1),
          ],
          row(
            t.documents,
            t.partyDocumentsDetail,
            SupportingDocumentsScreen(tenancyId: tenancy.id, api: api),
          ),
          const Divider(height: 1),
          row(
            t.partyRepairsAndHome,
            owner ? t.partyRepairsOwnerDetail : t.partyRepairsTenantDetail,
            TenancyScreen(tenancy: tenancy, api: api),
          ),
        ],
      ),
    );
  }
}

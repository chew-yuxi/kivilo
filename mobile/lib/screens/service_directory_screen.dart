import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../l10n/l10n.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_layout.dart';

class ServiceDirectoryScreen extends StatelessWidget {
  const ServiceDirectoryScreen({super.key, this.country = 'SG'});

  final String country;

  @override
  Widget build(BuildContext context) {
    final isMalaysia = country == 'MY';
    return Scaffold(
      appBar: AppBar(title: Text(t.homeUrgentServices)),
      body: KiviloContent(
        maxWidth: 840,
        child: ListView(
          padding: kiviloScreenPadding,
          children: [
            Card(
              color: Theme.of(context).colorScheme.errorContainer,
              clipBehavior: Clip.antiAlias,
              child: Column(
                children: [
                  ListTile(
                    leading: Icon(
                      isMalaysia
                          ? Icons.emergency_outlined
                          : Icons.local_police_outlined,
                    ),
                    title: Text(
                      isMalaysia ? t.emergencyServices : t.policeEmergency,
                    ),
                    subtitle: const Text('999'),
                    trailing: const Icon(Icons.call_outlined),
                    onTap: () => launchUrl(Uri.parse('tel:999')),
                  ),
                  if (!isMalaysia)
                    ListTile(
                      leading: const Icon(Icons.fire_truck_outlined),
                      title: Text(t.fireAmbulance),
                      subtitle: const Text('995'),
                      trailing: const Icon(Icons.call_outlined),
                      onTap: () => launchUrl(Uri.parse('tel:995')),
                    ),
                ],
              ),
            ),
            const SizedBox(height: kiviloSectionGap),
            KiviloSectionHeading(
              title: t.kiviloPartners,
              subtitle: t.kiviloPartnersDetail,
            ),
            const SizedBox(height: kiviloHeadingGap),
            KiviloNotice(
              tone: KiviloTone.info,
              child: Text(t.partnersEmptyNotice),
            ),
          ],
        ),
      ),
    );
  }
}

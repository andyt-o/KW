<!-- App shell: skip link, top bar, offline banner, the page matched by the hash router with its access guard, and the footer. Mounted by main.ts. -->
<script lang="ts">
  import { onMount } from 'svelte';
  import { t } from './lib/i18n';
  import { decideAccess } from './lib/router/match';
  import { router } from './lib/router/router.svelte';
  import { session } from './lib/session/session.svelte';
  import { preferences } from './lib/preferences/preferences.svelte';
  import { connection } from './lib/net/online.svelte';
  import { describeError } from './lib/ui/errors';
  import Notice from './lib/ui/Notice.svelte';
  import Spinner from './lib/ui/Spinner.svelte';
  import TopBar from './lib/shell/TopBar.svelte';
  import Footer from './lib/shell/Footer.svelte';
  import OfflineBanner from './lib/shell/OfflineBanner.svelte';
  import Landing from './pages/Landing.svelte';
  import SignUp from './pages/SignUp.svelte';
  import SignIn from './pages/SignIn.svelte';
  import Terms from './pages/Terms.svelte';
  import Privacy from './pages/Privacy.svelte';
  import Invite from './pages/Invite.svelte';
  import GuestSignIn from './pages/GuestSignIn.svelte';
  import MapOverview from './pages/MapOverview.svelte';
  import Maps from './pages/Maps.svelte';
  import Discover from './pages/Discover.svelte';
  import MapPlan from './pages/MapPlan.svelte';
  import MapView from './pages/MapView.svelte';
  import MapMembers from './pages/MapMembers.svelte';
  import MapSettings from './pages/MapSettings.svelte';
  import Account from './pages/Account.svelte';
  import MapChat from './pages/MapChat.svelte';
  import MapRoutes from './pages/MapRoutes.svelte';
  import MapPolls from './pages/MapPolls.svelte';
  import MapPoll from './pages/MapPoll.svelte';
  import MapRoles from './pages/MapRoles.svelte';
  import MapTrash from './pages/MapTrash.svelte';
  import MapAudit from './pages/MapAudit.svelte';
  import Offers from './pages/Offers.svelte';
  import Billing from './pages/Billing.svelte';
  import BillingCheckout from './pages/BillingCheckout.svelte';
  import BillingReturn from './pages/BillingReturn.svelte';
  import NotFound from './pages/NotFound.svelte';
  import NotBuilt from './pages/NotBuilt.svelte';

  const access = $derived(
    decideAccess(router.match.route.access, router.match.params.mapId, router.path, {
      loading: session.loading,
      signedIn: session.signedIn,
      guestMapId: session.guest?.mapId ?? null,
    }),
  );

  let startupError = $state<string | null>(null);

  $effect(() => {
    if (access.kind === 'redirect') {
      router.navigate(access.hash);
    }
  });

  $effect(() => {
    if (session.loading) {
      return;
    }
    const load = session.signedIn ? preferences.loadAccount() : Promise.resolve(preferences.loadLocal());
    load.catch((error: unknown) => {
      startupError = describeError(error);
    });
  });

  function skipToContent(event: MouseEvent): void {
    event.preventDefault();
    document.getElementById('main')?.focus();
  }

  $effect(() => preferences.watchSystemMedia());
  $effect(() => connection.watch());

  onMount(() => {
    session.refresh().catch((error: unknown) => {
      startupError = describeError(error);
    });
  });
</script>

<div class="app-shell">
  <a class="skip-link" href="#main" onclick={skipToContent}>{t('shell.skipToContent')}</a>
  <TopBar />
  <OfflineBanner />
  <main id="main" class="app-main" tabindex="-1">
    {#if startupError}
      <Notice tone="error" message={startupError} onDismiss={() => (startupError = null)} />
    {/if}
    {#if access.kind === 'render'}
      {#if router.match.route.name === 'landing'}
        <Landing />
      {:else if router.match.route.name === 'signUp'}
        <SignUp />
      {:else if router.match.route.name === 'signIn'}
        <SignIn />
      {:else if router.match.route.name === 'terms'}
        <Terms />
      {:else if router.match.route.name === 'privacy'}
        <Privacy />
      {:else if router.match.route.name === 'invite'}
        <Invite params={router.match.params} />
      {:else if router.match.route.name === 'guestSignIn'}
        <GuestSignIn params={router.match.params} />
      {:else if router.match.route.name === 'mapOverview'}
        <MapOverview params={router.match.params} />
      {:else if router.match.route.name === 'maps'}
        <Maps />
      {:else if router.match.route.name === 'discover'}
        <Discover />
      {:else if router.match.route.name === 'mapPlan'}
        <MapPlan params={router.match.params} />
      {:else if router.match.route.name === 'mapView'}
        <MapView params={router.match.params} />
      {:else if router.match.route.name === 'mapMembers'}
        <MapMembers params={router.match.params} />
      {:else if router.match.route.name === 'mapSettings'}
        <MapSettings params={router.match.params} />
      {:else if router.match.route.name === 'mapChat'}
        <MapChat params={router.match.params} />
      {:else if router.match.route.name === 'mapRoutes'}
        <MapRoutes params={router.match.params} />
      {:else if router.match.route.name === 'mapPolls'}
        <MapPolls params={router.match.params} />
      {:else if router.match.route.name === 'mapPoll'}
        <MapPoll params={router.match.params} />
      {:else if router.match.route.name === 'mapRoles'}
        <MapRoles params={router.match.params} />
      {:else if router.match.route.name === 'mapTrash'}
        <MapTrash params={router.match.params} />
      {:else if router.match.route.name === 'mapAudit'}
        <MapAudit params={router.match.params} />
      {:else if router.match.route.name === 'settings'}
        <Account />
      {:else if router.match.route.name === 'offers'}
        <Offers />
      {:else if router.match.route.name === 'billing'}
        <Billing />
      {:else if router.match.route.name === 'billingCheckout'}
        <BillingCheckout />
      {:else if router.match.route.name === 'billingReturn'}
        <BillingReturn />
      {:else if router.match.route.name === 'notFound'}
        <NotFound />
      {:else}
        <NotBuilt />
      {/if}
    {:else}
      <Spinner />
    {/if}
  </main>
  <Footer />
</div>

<?php
/**
 * delivery-kid's tokens, for a client that never views a page: a bot (blu, #connectome, 4 Dec 2026: "the wiki only
 * hands out delivery-kid's upload and finalize tokens in a browser page view ... so a bot password gets none").
 *
 * A browser reads them from the page it's on (Hooks::onBeforePageDisplay, Special:DeliverRecord and its kin). A bot
 * logs in with a bot password and asks here:
 *
 *   POST api.php?action=deliverykidtokens
 *   → { "deliverykidtokens": { "url", "user", "timestamp", "upload", "finalize"? } }
 *
 * They're the same tokens (DeliveryKidTokens), so delivery-kid checks them as it checks a browser's, and they last as
 * long: send user, timestamp and token with each request, and ask again once delivery-kid turns them away.
 *
 * Who gets what is who may: an upload token for upload-to-delivery-kid, a finalize token for finalize-release, both
 * the release group's. A bot password carries them only with its "Deliver to delivery-kid" grant (extension.json,
 * GrantPermissions), so a bot made for something else gets neither, whatever its account's groups.
 *
 * @file
 * @ingroup Extensions
 */

namespace MediaWiki\Extension\PickiPediaReleases;

use ApiBase;

class ApiDeliveryKidTokens extends ApiBase {

	/**
	 * @inheritDoc
	 */
	public function execute(): void {
		if ( !$this->getUser()->isRegistered() ) {
			$this->dieWithError( 'apierror-mustbeloggedin-generic', 'notloggedin' );
		}
		$this->checkUserRightsAny( 'upload-to-delivery-kid' );

		$config = $this->getConfig();
		$apiKey = (string)$config->get( 'DeliveryKidApiKey' );
		$apiUrl = (string)$config->get( 'DeliveryKidUrl' );
		if ( $apiKey === '' || $apiUrl === '' ) {
			$this->dieWithError( 'apierror-pickipediareleases-nodeliverykid', 'nodeliverykid' );
		}

		$username = $this->getUser()->getName();
		$timestamp = DeliveryKidTokens::now();
		$tokens = [
			'url' => $apiUrl,
			'user' => $username,
			'timestamp' => $timestamp,
			'upload' => DeliveryKidTokens::mint( $apiKey, 'upload', $username, $timestamp ),
		];
		if ( $this->getAuthority()->isAllowed( 'finalize-release' ) ) {
			$tokens['finalize'] = DeliveryKidTokens::mint( $apiKey, 'finalize', $username, $timestamp );
		}
		$this->getResult()->addValue( null, $this->getModuleName(), $tokens );
	}

	/**
	 * Posted, so a token never sits in a URL: not in a log line, a referrer or a browser's history.
	 *
	 * @return bool
	 */
	public function mustBePosted(): bool {
		return true;
	}

	/**
	 * @inheritDoc
	 */
	protected function getExamplesMessages(): array {
		return [
			'action=deliverykidtokens' => 'apihelp-deliverykidtokens-example',
		];
	}
}

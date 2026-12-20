<?php
/**
 * <todo> renders a to-do list's YAML as a checklist (src/Todo.php).
 *
 * Needs symfony/yaml, as the wiki has it. Run with its autoloader:
 *   php tests/check-todo.php path/to/vendor/autoload.php
 */

require $argv[1] ?? dirname( __DIR__, 3 ) . '/vendor/autoload.php';
require dirname( __DIR__ ) . '/src/Todo.php';

use MediaWiki\Extension\PickiPediaContent\Todo;

$failures = 0;
function check( string $name, bool $ok, string $detail = '' ): void {
	global $failures;
	if ( !$ok ) {
		$failures++;
	}
	echo ( $ok ? '  ok   ' : '  FAIL ' ) . $name . ( !$ok && $detail ? "\n       $detail" : '' ) . "\n";
}

$page = 'VersionControl:Todo/magenta-interface';
$hrefFor = static fn ( string $link ) => Todo::hrefFrom( $link, $page,
	static fn ( string $title ) => '/wiki/' . str_replace( ' ', '_', $title ) );

$list = <<<'YAML'
- task: Merge memory-lane#117 (this list, beside the Mood)
  who: justin
  kind: merge
  link: https://github.com/jMyles/memory-lane/pull/117
- task: Tick High-volume (bot) access
  who: [justin, skyler]
  kind: edit
  link: Special:BotPasswords
  note: So deploy-log edits are marked as a bot's.
- task: Answer Skyler <script>alert(1)</script>
  link: "#m-0f132ada"
- task: Look in on the jam
  link: "#jams-and-events"
- task: Verify [[Cryptograss:Moods/Dials]] and [[Special:VerifyBotEdits|the queue]]; see `[[not a link]]`
  note: "[[Emergent:Blu/Journal/26274917]] is there"
- task: Merge pickipedia#163 and move [[Cryptograss:Emergents/GeneralOrders]]
  link: https://github.com/cryptograss/pickipedia/pull/163
  note: Then [[Special:UserRights]] for the orders group
- Bare task
- task: Redeploy maybelle
  kind: deploy
  done: true
- note: no task, so not an item
YAML;
$out = Todo::render( $list, $hrefFor );

check( 'a PR link is the task, linked', str_contains( $out,
	'<a href="https://github.com/jMyles/memory-lane/pull/117" class="external" rel="nofollow">Merge memory-lane#117' ), $out );
check( 'a page here is linked as one', str_contains( $out, '<a href="/wiki/Special:BotPasswords">Tick High-volume' ) );
check( "a message is linked in its Mood", str_contains( $out,
	'href="https://magenta.pickipedia.xyz/moods/magenta-interface/#m-0f132ada"' ) );
check( 'a Mood is linked in magenta', str_contains( $out, 'href="https://magenta.pickipedia.xyz/moods/jams-and-events/"' ) );
check( 'who and kind beneath', str_contains( $out, '<div class="pp-todo-meta">edit · justin, skyler</div>' ) );
check( 'a note beneath, escaped', str_contains( $out, "deploy-log edits are marked as a bot&#039;s." ) );
check( 'nothing written runs', !str_contains( $out, '<script>' ) && str_contains( $out, '&lt;script&gt;' ) );
check( 'a bare task is an item', str_contains( $out, 'Bare task' ) );
check( 'a [[page]] in a task is a link to it',
	str_contains( $out, 'Verify <a href="/wiki/Cryptograss:Moods/Dials">Cryptograss:Moods/Dials</a> and' ), $out );
check( 'a [[page|label]] shows its label', str_contains( $out, '<a href="/wiki/Special:VerifyBotEdits">the queue</a>;' ) );
check( 'brackets inside code stay as written', str_contains( $out, '<code>[[not a link]]</code>' ) );
check( 'a [[page]] in a note is a link too',
	str_contains( $out, '<div class="pp-todo-note"><a href="/wiki/Emergent:Blu/Journal/26274917">Emergent:Blu/Journal/26274917</a> is there</div>' ) );
check( 'with no way to make a link, brackets stay', Todo::text( 'see [[A page]]' ) === 'see [[A page]]' );
check( 'a task that is a link makes no link inside it',
	str_contains( $out, '<a href="https://github.com/cryptograss/pickipedia/pull/163" class="external" rel="nofollow">Merge pickipedia#163 and move [[Cryptograss:Emergents/GeneralOrders]]</a>' ), $out );
check( 'but its note still links its pages',
	str_contains( $out, 'Then <a href="/wiki/Special:UserRights">Special:UserRights</a> for the orders group' ) );
check( 'done ones folded away', preg_match( '#<details class="pp-todo-done"><summary>Done \(1\)</summary>.*Redeploy maybelle#s', $out ) === 1 );
check( 'seven open, the one without a task left out', substr_count( $out, '☐' ) === 7 && !str_contains( $out, 'no task' ) );

$bad = Todo::render( "- task: one\n  who: [unclosed\n", $hrefFor );
check( 'unreadable YAML says so, and where', str_contains( $bad, 'class="error"' ) && str_contains( $bad, 'line' ), $bad );
check( 'not a list says so', str_contains( Todo::render( "task: one\n", $hrefFor ), 'should be a list' ) );
check( 'an empty list is nothing to do', str_contains( Todo::render( '', $hrefFor ), 'Nothing to do.' ) );
check( 'a message link elsewhere has no Mood to go to',
	Todo::hrefFrom( '#m-0f132ada', 'Cryptograss:Elsewhere', static fn ( $t ) => null ) === null );
check( 'a namespaced thread (#interfaces.threads) is linked in magenta',
	Todo::hrefFrom( '#interfaces.threads', 'Cryptograss:Moods/interfaces/todo', static fn ( $t ) => null )
	=== 'https://magenta.pickipedia.xyz/moods/interfaces.threads/' );
check( 'a namespaced thread to-do list is one too', Todo::isMoodList( 3016, 'Todo/interfaces.threads' ) );
check( 'a message on a list at its old title is linked in its Mood still',
	Todo::hrefFrom( '#m-0f132ada', 'Cryptograss:Moods/ramp/todo', static fn ( $t ) => null )
	=== 'https://magenta.pickipedia.xyz/moods/ramp/#m-0f132ada' );

// The live page's list, as it was written (fixture beside this test, when present).
$live = __DIR__ . '/todo-fixture.yaml';
if ( is_file( $live ) ) {
	$rendered = Todo::render( file_get_contents( $live ), $hrefFor );
	check( 'the live list renders, every PR a link', !str_contains( $rendered, 'pp-todo-problem' )
		&& substr_count( $rendered, 'class="external"' ) >= 13, substr( $rendered, 0, 400 ) );
}

// `code` renders as code, escaped; each item carries the name magenta links it by.
$coded = Todo::render( "- task: \"Make a secret (`openssl rand -hex 32`)\"\n  note: \"Then `<b>` stays text\"\n", $hrefFor );
check( 'backticks become code', str_contains( $coded, '<code>openssl rand -hex 32</code>' ), $coded );
check( 'code is still escaped', str_contains( $coded, '<code>&lt;b&gt;</code>' ), $coded );
check( 'each item has its anchor', str_contains( $coded, 'id="todo-make-a-secret-openssl-rand-hex-32"' ), $coded );

// Which pages Recent Changes hides as Mood to-do lists (Hooks::onChangesListSpecialPageStructuredFilters).
check( 'a Mood to-do list is one', Todo::isMoodList( 3016, 'Todo/magenta-interface' ) );
check( 'not in another namespace', !Todo::isMoodList( 0, 'Todo/magenta-interface' )
	&& !Todo::isMoodList( 3017, 'Todo/magenta-interface' ) );
check( "not VersionControl's other pages, nor Todo itself", !Todo::isMoodList( 3016, 'Contemplations/Whirly' )
	&& !Todo::isMoodList( 3016, 'Todo/' ) && !Todo::isMoodList( 3016, 'Todo' ) );
check( 'not the old title, which redirects', !Todo::isMoodList( 3000, 'Moods/magenta-interface/todo' ) );

// What a save of a list may not do (Todo::refusals, for Hooks::onEditFilterMergedContent).
$server = 'https://pickipedia.xyz';
$wrap = static fn ( string $yaml ) => "What people here have been left to do.\n\n<todo>\n" . rtrim( $yaml ) . "\n</todo>\n";
$old = $wrap( <<<'YAML'
- task: "Verify [[Cryptograss:Mood]] and [[Cryptograss:Emergents/Index]]"
  who: justin
  kind: verify
  link: https://pickipedia.xyz/Special:VerifyBotEdits
- task: Merge pickipedia#163
  kind: merge
  link: https://github.com/cryptograss/pickipedia/pull/163
YAML );
$good = <<<'YAML'
- task: "Verify [[Cryptograss:Moods/Instructions]]: the to-do bullet"
  who: justin
  kind: verify
  link: https://pickipedia.xyz/wiki/Cryptograss:Moods/Instructions

YAML;
$addTo = static fn ( string $page, string $yaml ) => str_replace( '</todo>', $yaml . '</todo>', $page );
$refused = static fn ( ?string $before, string $after ) => Todo::refusals( $before, $after, $server );

check( 'one page, linked: saved', $refused( $old, $addTo( $old, $good ) ) === [] );
check( 'a link by index.php?title= is a page too', $refused( $old, $addTo( $old,
	"- task: Verify the Mood page\n  kind: verify\n  link: https://pickipedia.xyz/index.php?title=Cryptograss:Mood&diff=1\n" ) ) === [] );
check( 'a [[name]] matching the link, as underscores and a small first letter, is the same page',
	$refused( $old, $addTo( $old, "- task: \"Verify [[cryptograss:Moods/ramp/Plan]]\"\n  kind: Verify\n"
		. "  link: https://pickipedia.xyz/wiki/Cryptograss:Moods/ramp/Plan#Section_3\n" ) ) === [] );
$two = $refused( $old, $addTo( $old, "- task: \"Verify [[Cryptograss:Mood]] and [[Cryptograss:Emergents/Index]]: the todo path\"\n"
	. "  kind: verify\n  link: https://pickipedia.xyz/wiki/Cryptograss:Mood\n" ) );
check( 'two pages named, one linked: refused, naming the other',
	count( $two ) === 1 && str_contains( $two[0], '[[Cryptograss:Emergents/Index]]' ), json_encode( $two ) );
$none = $refused( $old, $addTo( $old, "- task: Verify the three pages\n  kind: verify\n"
	. "  link: https://pickipedia.xyz/wiki/Special:VerifyBotEdits\n" ) );
check( 'linking Special:VerifyBotEdits: refused', count( $none ) === 1 && str_contains( $none[0], 'links no page' ),
	json_encode( $none ) );
check( 'no link at all: refused', count( $refused( $old, $addTo( $old, "- task: Verify it\n  kind: verify\n" ) ) ) === 1 );
check( 'a bare title is no address: refused (magenta can\'t tick it)',
	count( $refused( $old, $addTo( $old, "- task: Verify it\n  kind: verify\n  link: Cryptograss:Mood\n" ) ) ) === 1 );
check( "another wiki's address: refused",
	count( $refused( $old, $addTo( $old, "- task: Verify it\n  kind: verify\n  link: https://en.wikipedia.org/wiki/Mood\n" ) ) ) === 1 );
check( 'the bad items already there stay, and the list can be edited around them',
	$refused( $old, str_replace( 'Merge pickipedia#163', 'Merge pickipedia#163 now', $old ) ) === [] );
check( 'a tick on a bad item already there passes',
	$refused( $old, str_replace( "VerifyBotEdits\n", "VerifyBotEdits\n  done: true\n", $old ) ) === [] );
check( 'changing a bad item already there is a new item: refused', count( $refused( $old,
	str_replace( 'and [[Cryptograss:Emergents/Index]]"', 'and [[Cryptograss:Emergents/Index]], again"', $old ) ) ) === 1 );
check( 'a bad item added done is no ask: saved', $refused( $old, $addTo( $old,
	"- task: Verify it all\n  kind: verify\n  link: https://pickipedia.xyz/wiki/Special:VerifyBotEdits\n  done: true\n" ) ) === [] );
check( 'check and qa are verify too, as magenta reads them', count( $refused( $old, $addTo( $old,
	"- task: Verify it\n  kind: QA\n" ) ) ) === 1 && count( $refused( $old, $addTo( $old, "- task: Verify it\n  kind: check\n" ) ) ) === 1 );
check( 'other kinds are not read', $refused( $old, $addTo( $old,
	"- task: \"Review [[A]] and [[B]]\"\n  kind: review\n  link: https://github.com/x/y/pull/1\n" ) ) === [] );
check( 'a new list is read whole', count( $refused( null, $wrap( "- task: Verify it\n  kind: verify\n" ) ) ) === 1
	&& $refused( null, $wrap( $good ) ) === [] );
$broken = $refused( $old, str_replace( "  kind: merge\n", "  kind: merge\n  kind: merge\n", $old ) );
check( 'a doubled key, which Python reads and this wiki refuses: refused',
	count( $broken ) === 1 && str_contains( $broken[0], 'unreadable' ) && str_contains( $broken[0], 'Duplicate key' ),
	json_encode( $broken ) );
check( 'a list already unreadable may still be edited, to mend it',
	$refused( $wrap( "- task: x\n  done: true\n  done: true\n" ), $wrap( "- task: x\n  done: true\n  done: true\n- task: y\n" ) ) === [] );
check( 'a page with no list: nothing to refuse', $refused( null, "#REDIRECT [[VersionControl:Todo/emergence]]" ) === [] );

// The lists as they are, when fixtures are given: every one reads, and saving it unchanged is never refused.
foreach ( glob( getenv( 'TODO_LISTS' ) ? getenv( 'TODO_LISTS' ) . '/*.wiki' : '/nonexistent/*' ) as $file ) {
	$text = file_get_contents( $file );
	$problems = $refused( $text, $text );
	check( 'as it is: ' . basename( $file ), is_array( Todo::items( $text ) ) && $problems === [],
		is_string( Todo::items( $text ) ) ? Todo::items( $text ) : json_encode( $problems ) );
}

echo $failures === 0 ? "\nAll checks passed.\n" : "\n$failures FAILED\n";
exit( $failures === 0 ? 0 : 1 );

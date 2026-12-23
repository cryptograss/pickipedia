-- Checks for Module:Trophy that need no wiki: reading the kept lines, and keeping score.
--
-- Run from the extension root:  lua tests/check-trophy.lua
package.path = "./lua/?.lua;" .. package.path

local failures = 0
local function check( name, got, want )
	if got == want then
		print( "  ok   " .. name )
	else
		failures = failures + 1
		print( "  FAIL " .. name .. "\n       wanted " .. tostring( want ) .. ", got " .. tostring( got ) )
	end
end

local trophy = require( 'pickipedia.trophy' )

local shelf = [[
<!-- what Rabbithole's ⭐ keep put here, oldest first -->
{{Trophy|kind=rabbithole|title=Down the Station Inn|by=SkymanJenkins|block=26660300|song1=Paint Exchange|song2=Jerusalem Ridge|via2=Billy Strings|song3=Big Mon|via3=Ronnie McCoury|play=/rabbithole/?tracks=a%7Cb%7Cc}}
{{Trophy|kind=graph|title=|by=JMyles|from=Justin Holmes|to=Bill Monroe|link=/bacon?from=a&to=b}}
{{ trophy |kind=rabbithole|by=SkymanJenkins|song1=August|song2=Silver 44|via2=Kyle Tuttle}}
{{Trophy|kind=rabbithole|by=JMyles|song1=One|song2=Two|song3=Three|song4=Four}}
]]

print( "\nReading the lines:" )
local calls = trophy._calls( shelf )
check( "four calls, in the order written", #calls, 4 )
check( "a name and its value", calls[ 1 ].title, "Down the Station Inn" )
check( "an empty value is empty", calls[ 2 ].title, "" )
check( "the template's name in any case, with spaces", calls[ 3 ].song1, "August" )
check( "a link keeps its own = and &", calls[ 2 ].link, "/bacon?from=a&to=b" )

print( "\nA rabbithole's songs:" )
local songs = trophy._songs( calls[ 1 ] )
check( "three songs", #songs, 3 )
check( "the first was nobody's to follow", songs[ 1 ].via, nil )
check( "who led to the second", songs[ 2 ].via, "Billy Strings" )
check( "the third", songs[ 3 ].song, "Big Mon" )
check( "a graph has none", #trophy._songs( calls[ 2 ] ), 0 )

print( "\nThe board:" )
local board = trophy._board( calls )
check( "two keepers", #board.most, 2 )
check( "a tie goes by name", board.most[ 1 ].by, "JMyles" )
check( "each kept two", board.most[ 2 ].kept, 2 )
check( "a graph isn't a rabbithole's depth", #board.deepest, 3 )
check( "deepest first", board.deepest[ 1 ].songs, 4 )
check( "the next deepest", board.deepest[ 2 ].args.title, "Down the Station Inn" )
-- Drawn, with as much of mw as the drawing asks for.
print( "\nWhere the names lead:" )
mw = {
	text = { nowiki = function ( s ) return s end },
	site = { server = 'https://pickipedia.xyz' },
	language = { getContentLanguage = function () return { formatNum = function ( _, n ) return tostring( n ) end } end },
	title = { new = function ( name )
		return { prefixedText = name, getContent = function () return shelf end }
	end },
}
local function drawn( from )
	return trophy.case( { getParent = function () return nil end, args = { from = from } } )
end
local everyones = drawn( 'Trophy case/shelf' )
local own = drawn( 'User:SkymanJenkins/Rabbitholes/shelf' )
check( "a keeper's name goes to their shelf", everyones:find( '[[User:SkymanJenkins/Rabbitholes|SkymanJenkins]]', 1, true ) ~= nil, true )
check( "and never to a user page they may not have", everyones:find( '[[User:SkymanJenkins|', 1, true ), nil )
check( "a person's shelf leads to the Trophy case", own:find( '[[Trophy case]]', 1, true ) ~= nil, true )
check( "the Trophy case doesn't lead to itself", everyones:find( '[[Trophy case]]', 1, true ), nil )


print( failures == 0 and "\nall passed" or ( "\n" .. failures .. " failed" ) )
os.exit( failures == 0 and 0 or 1 )

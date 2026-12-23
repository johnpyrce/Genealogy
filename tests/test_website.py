"""Regressions for photo link stability and publication integrity."""
import hashlib
import json
from pathlib import Path
import tempfile
import unittest
from urllib.parse import quote
from unittest.mock import patch

from scripts import build_website, website, visitor_access


class WebsiteTests(unittest.TestCase):
    def test_page_navigation_follows_section_order_and_wraps(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            cases = [
                ("index.html", "", "/sources/"),
                ("names/index.html", "/sources/", "/names/goscinski/"),
                ("names/pyrce/index.html", "/names/pyrc/", "/analytics/"),
                ("tree/viewer/index.html", "/tree/overview/", "/tree/current-generations/"),
                ("tree/text/index.html", "/tree/surnames/", "/download/"),
                ("america/photos/stanley/index.html", "/america/photos/ted/", "/"),
            ]
            with patch.object(build_website, "DIST", output):
                for path, previous, following in cases:
                    with self.subTest(path=path):
                        build_website.write_page(path, "Example", "<p>Content</p>", "Example")
                        content = (output / path).read_text(encoding="utf-8")
                        previous_link = f'<a href="{previous}" rel="prev">Previous</a>' if previous else ""
                        navigation = (
                            '<nav class="page-navigation" aria-label="Page sequence">'
                            f'{previous_link}'
                            f'<a href="{following}" rel="next">Next</a></nav>'
                        )
                        self.assertIn(f"<p>Content</p>\n{navigation}</main>", content)

    def test_america_next_leads_through_the_photo_gallery_to_the_archive(self):
        with tempfile.TemporaryDirectory() as directory:
            photos = Path(directory) / "photos"
            photos.mkdir()
            output = Path(directory) / "site"
            config = dict(build_website.CONFIG, collections={"america": {"directory": str(photos)}})
            with patch.object(build_website, "DIST", output), \
                 patch.object(build_website, "CONFIG", config):
                build_website.build_america()
            self.assertFalse((output / "america/index.html").exists())
            gallery = (output / "america/photos/index.html").read_text(encoding="utf-8")
            self.assertIn('<a href="/america/timeline/" rel="prev">Previous</a>', gallery)
            self.assertNotIn('href="/america/"', gallery)
            self.assertIn('<a href="https://archive.pyrce.org" rel="next">Next</a>', gallery)

    def test_illustrated_america_timeline_copies_editable_story_and_renders_collection(self):
        config = build_website.CONFIG["america_timeline"]
        content = build_website.ROOT / config["content"]
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            photo = {"filename": "1933 - Citizenship Petition.png", "caption": "Citizenship papers",
                     "preview": "/assets/photos/sophie-joseph/petition.jpg", "source": "/america/photos/petition/"}
            with patch.object(build_website, "DIST", output), \
                 patch.object(build_website, "america_link_map", return_value={}):
                build_website.build_america_timeline([photo])
            route = (output / config["output"]).parent
            self.assertEqual((route / "stories.md").read_bytes(), (content / "stories.md").read_bytes())
            page = (route / "index.html").read_text(encoding="utf-8")
            self.assertIn('id="featured-documents-1933"', page)
            self.assertIn('href="/america/photos/petition/" data-gallery-photo', page)
            self.assertEqual(page.count("/assets/photos/sophie-joseph/petition.jpg"), 1)
            self.assertTrue((route / "images/Be1.webp").is_file())
            self.assertNotIn('href="/america/"', page)
            navigation = (
                '<nav class="page-navigation" aria-label="Page sequence">'
                '<a href="/photos/" rel="prev">Previous</a>'
                '<a href="/america/photos/" rel="next">Next</a></nav>'
            )
            self.assertIn(navigation, page)
            self.assertRegex(page, r'<script type="module" src="timeline\.js\?v=[a-f0-9]{12}"></script>')
            self.assertNotIn('aria-label="Follow a family member"', page)
            self.assertEqual(page.count('<template id="evidence-stanley-records">'), 1)
            sophie_family = page.split('<template id="evidence-sophie-family">', 1)[1].split('</template>', 1)[0]
            self.assertIn('href="/photos/1950s-jan-marianna-goscinski-family-wedding-17b3fda6d8e0/"', sophie_family)
            self.assertIn('href="/photos/1950s-jan-marianna-goscinski-family-wedding-reimagined-f7af137cb984/"', sophie_family)
            self.assertIn('<h2>Birth dates by source</h2>', page)
            self.assertIn('<h2>How did &quot;Pyrć&quot; become &quot;Pyrce&quot;?</h2>', page)
            self.assertLess(page.index('id="chapters"'), page.index('id="birth-dates"'))
            self.assertLess(page.index('id="birth-dates"'), page.index('id="addresses"'))
            self.assertLess(page.index('id="addresses"'), page.index('id="pyrce-name"'))
            self.assertIn("<td>2406 South Spaulding Avenue, Chicago</td>", page)
            for section in ("birth-dates", "pyrce-name"):
                reference = page.split(f'<section id="{section}"', 1)[1].split("</section>", 1)[0]
                self.assertIn('<details class="research"><summary>Explore the evidence</summary>', reference)
                self.assertLess(reference.index("<p>"), reference.index("<details"))
                self.assertLess(reference.index("<details"), reference.index("<table>"))
            story = (route / "stories.md").read_text(encoding="utf-8")
            last_heading = [line for line in story.splitlines() if line.startswith("# ") or line.startswith("## ")][-1]
            self.assertTrue(last_heading.startswith("## 1964 | Sophie’s death |"))

    def test_naturalization_evidence_gives_name_column_more_width(self):
        stylesheet = (build_website.ROOT / "website/america-timeline/timeline.css").read_text(encoding="utf-8")
        self.assertIn("#year-1936-joseph-naturalization .research th:first-child {width:28%}", stylesheet)

    def test_timeline_evidence_rejects_repeated_and_missing_references(self):
        evidence = "## arrival | Arrival in the US\n\nEditable evidence."
        html = build_website.render_timeline_evidence(evidence, "> arrival", {})
        self.assertIn("<h4>Arrival in the US</h4>", html)
        self.assertIn("<p>Editable evidence.</p>", html)
        for story in ("> arrival\n> arrival", "> missing"):
            with self.subTest(story=story), self.assertRaises(ValueError):
                build_website.render_timeline_evidence(evidence, story, {})

    def test_timeline_family_documents_use_decades_and_file_overrides(self):
        source = "/america/photos/census/"
        photo = {
            "filename": "1940 - Census.jpg",
            "caption": "Sophie & family",
            "preview": "/assets/census.jpg",
            "source": source,
        }
        story = "# Origins | Muszyna | Before the crossing\n# 1940s | Chicago | The war years"
        config = {
            "family_document_chapters": {"default": "Origins", "1940": "1940s"},
            "family_document_features": {"1940s": [photo["filename"]]},
            "family_document_shelves": {"1940s": ["Family portrait.jpg"]},
            "family_document_omissions": ["Crop.jpg"],
        }
        photos = [photo, dict(photo, filename="Family portrait.jpg"), dict(photo, filename="Undated.jpg")]
        result = build_website.render_timeline_family_documents(
            [*photos, dict(photo, filename="Crop.jpg")], story, config,
        )
        self.assertIn('id="featured-documents-1940s"', result)
        self.assertEqual(result.count("View 1 more"), 2)
        self.assertIn('id="featured-documents-Origins"', result)
        self.assertEqual(result.count(f'href="{source}"'), len(photos))
        self.assertIn("Sophie &amp; family", result)

    def test_reunion_index_and_links(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            with patch.object(build_website, "DIST", output):
                build_website.build_reunion()
            page = (output / build_website.CONFIG["reunion"]["output"]).read_text(encoding="utf-8")
            self.assertEqual(page.count('id="guest-'), 52)
            self.assertEqual(page.count('id="key-'), 52)
            self.assertEqual(page.count('family_tree.html?person='), 37)
            self.assertIn('family_tree.html?person=169">Paweł Gościński', page)
            self.assertIn('href="/sources/#current-generations"', page)
            title = "Current generations from 2026 Muszyna family reunion"
            self.assertIn(f"<h1>{title}</h1>", page)
            self.assertIn(f"<title>{title} · Our Polish Family History</title>", page)
            intro = build_website.read(build_website.CONFIG["documents"]["home"]["source"])
            trip_url = intro.split("[visit](", 1)[1].split(")", 1)[0]
            self.assertIn(f'href="{trip_url}"', page)
            self.assertNotIn("Approximate age", page)

    def test_generated_tree_views_use_configured_routes_and_related_links(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            config = dict(build_website.CONFIG, tree_surnames={
                'source': 'artifacts/interactive/surname_stream.html',
                'output': 'tree/surname-test/app/index.html',
                'page': 'tree/surname-test/index.html',
            }, tree_atlas={
                'source': 'artifacts/interactive/generation_atlas_views.html',
                'output': 'tree/atlas-test/app/index.html',
                'page': 'tree/atlas-test/index.html',
            })

            def copy_fixture(source, target):
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_text(source.name, encoding='utf-8')

            with patch.object(build_website, 'DIST', output), \
                 patch.object(build_website, 'CONFIG', config), \
                 patch.object(build_website, 'copy_file', side_effect=copy_fixture):
                build_website.build_tree()
            index = (output / 'tree/index.html').read_text(encoding='utf-8')
            introduction, cards = index.split('<nav class="section-grid" aria-label="Family trees">', 1)
            intro_links = website.Links()
            intro_links.feed(introduction.split('<article class="document">', 1)[1])
            card_links = website.Links()
            card_links.feed(cards.split('</nav>', 1)[0])
            expected_order = [
                '/tree/overview/', '/tree/viewer/', '/tree/current-generations/', '/tree/graph/',
                '/tree/atlas/', '/tree/surnames/', '/tree/text/',
            ]
            self.assertEqual(intro_links.links, expected_order)
            expected_order[4:6] = ['/tree/atlas-test/', '/tree/surname-test/']
            self.assertEqual(card_links.links, expected_order)
            stream = (output / config['tree_surnames']['page']).read_text(encoding='utf-8')
            overview = (output / config['tree_overview']['page']).read_text(encoding='utf-8')
            self.assertIn('href="/tree/current-generations/">Current generations from 2026 Muszyna family reunion</a>', index)
            self.assertIn('href="/tree/surname-test/">Surname streams</a>', index)
            self.assertIn('src="/tree/surname-test/app/index.html" title="Surname streams"', stream)
            self.assertIn('href="/tree/overview/">Explore the generation overview</a>', stream)
            self.assertIn('href="/tree/text/">Complete family tree</a>', index)
            text_tree = (output / 'tree/text/index.html').read_text(encoding='utf-8')
            self.assertIn('<h1>Complete family tree</h1>', text_tree)
            self.assertIn('<title>Complete family tree</title>', text_tree)
            self.assertIn('href="/tree/surname-test/">Explore surname streams</a>', overview)
            self.assertEqual((output / config['tree_surnames']['output']).read_text(encoding='utf-8'),
                             'surname_stream.html')
            atlas = (output / config['tree_atlas']['page']).read_text(encoding='utf-8')
            viewer = (output / 'tree/viewer/index.html').read_text(encoding='utf-8')
            graph = (output / 'tree/graph/index.html').read_text(encoding='utf-8')
            self.assertIn('href="/tree/atlas-test/">Generation atlas</a>', index)
            self.assertIn('src="/tree/atlas-test/app/index.html" title="Generation atlas"', atlas)
            self.assertIn('href="/tree/viewer/">Explore the family-tree viewer</a>', atlas)
            self.assertIn('href="/tree/atlas-test/">Explore the generation atlas</a>', viewer)
            self.assertEqual((output / config['tree_atlas']['output']).read_text(encoding='utf-8'),
                             'generation_atlas_views.html')
            graph_links = website.Links()
            graph_links.feed(graph)
            graph_app = '/tree/graph/app/genealogy_relationship_graph.html'
            graph_url = next(link for link in graph_links.links if link.startswith(graph_app + '?v='))
            self.assertRegex(graph_url, r'\?v=[0-9a-f]{12}$')
            self.assertIn(f'{graph_url}&embed=1', graph_links.links)
            self.assertIn('/tree/graph/app/genealogy_relationship_graph_help.html', graph_links.links)

    def test_script_url_changes_when_wheel_handling_changes(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            templates = root / 'website/templates'
            templates.mkdir(parents=True)
            for name in ['page.html', 'site.css', 'site.js', 'favicon.svg']:
                (templates / name).write_bytes((build_website.ROOT / 'website/templates' / name).read_bytes())
            with patch.object(build_website, 'ROOT', root):
                before = website.Links()
                before.feed(build_website.page('Relationship graph', '<p>Graph</p>'))
                script = templates / 'site.js'
                script.write_text(script.read_text(encoding='utf-8') + '\n// Updated handling\n', encoding='utf-8')
                after = website.Links()
                after.feed(build_website.page('Relationship graph', '<p>Graph</p>'))
            before_script = next(link for link in before.links if '/assets/site.js' in link)
            after_script = next(link for link in after.links if '/assets/site.js' in link)
            self.assertIn('?v=', before_script)
            self.assertNotEqual(before_script, after_script)

    def test_sources_include_gedcom_description_and_download_without_image(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            with patch.object(build_website, "DIST", output):
                build_website.build_sources()
            page = (output / "sources/index.html").read_text(encoding="utf-8")
            self.assertIn('<a id="s7"></a>', page)
            self.assertIn('id="current-generations"', page)
            self.assertIn('href="/tree/current-generations/"', page)
            self.assertIn('GEDCOM-formatted export from a manually created family tree in FamilySearch.org', page)
            self.assertIn('<td>S7</td>', page)
            self.assertIn('href="/assets/charts/PyrceFamily.ged"', page)
            self.assertNotIn('src="/assets/charts/PyrceFamily.ged"', page)
            self.assertEqual((output / "assets/charts/PyrceFamily.ged").read_bytes(),
                             (build_website.ROOT / "data/source-material/PyrceFamily.ged").read_bytes())

    def test_stories_index_and_individual_pages(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            with patch.object(build_website, 'DIST', output):
                build_website.build_stories()
            index = (output / 'stories/index.html').read_text(encoding='utf-8')
            self.assertIn('Leona Pyrce and Pyrce Park', index)
            self.assertNotIn('coming soon', index)
            self.assertNotIn('Prisoner card and translation', index)
            for story in build_website.CONFIG['stories'].values():
                route = '/' + story['output'].removesuffix('index.html')
                self.assertIn(f'href="{route}"', index)
                content = (output / story['output']).read_text(encoding='utf-8')
                self.assertIn('href="/stories/">Back to Stories</a>', content)
                parser = website.Links()
                parser.feed(content)
                for asset in story['assets'].values():
                    version = hashlib.sha256((output / asset).read_bytes()).hexdigest()[:12]
                    self.assertIn(f'/{asset}?v={version}', parser.links)

    def test_generated_icon_formats_and_versioned_links(self):
        from PIL import Image
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            with patch.object(build_website, 'DIST', output):
                build_website.build_assets()
            with Image.open(output / 'favicon.ico') as icon:
                self.assertEqual(icon.format, 'ICO')
            with Image.open(output / 'apple-touch-icon.png') as icon:
                self.assertEqual(icon.format, 'PNG')
                self.assertEqual(icon.size, (180, 180))
            self.assertEqual((output / 'apple-touch-icon.png').read_bytes(),
                             (output / 'apple-touch-icon-precomposed.png').read_bytes())
            self.assertIn('/assets/favicon.svg?v=', build_website.page('Example', '<p>Page</p>'))

    def test_photo_links_do_not_depend_on_gallery_order(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            photos = root / 'photos'
            photos.mkdir()
            (photos / '1930 - Census as Puirch.jpg').write_bytes(b'image')
            config = {'collections': {'america': {'directory': 'photos'}}}
            with patch.object(build_website, 'ROOT', root), patch.object(build_website, 'CONFIG', config):
                before = build_website.america_link_map()
                (photos / '1900 - Earlier photo.jpg').write_bytes(b'image')
                after = build_website.america_link_map()
            self.assertTrue(before.items() <= after.items())

    def test_slug_distinguishes_same_stem_and_transliterations(self):
        names = ['Zofia.jpg', 'Zofia.png', 'Gościński.jpg', 'Goscinski.jpg']
        self.assertEqual(len({build_website.photo_slug(x) for x in names}), len(names))

    def test_encoded_source_links_resolve_to_stable_photo_pages(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            photos = root / 'photos'
            photos.mkdir()
            name = '1905 - Józef? (line 5).gif'
            (photos / name).write_bytes(b'image')
            config = {'collections': {'america': {'directory': 'photos'}}}
            with patch.object(build_website, 'ROOT', root), patch.object(build_website, 'CONFIG', config):
                mapping = build_website.america_link_map()
            source = '../../media/SophieJoseph/' + name
            _, rendered = build_website.markdown(f'[Manifest]({quote(source, safe="/")})', mapping)
            self.assertEqual(rendered, f'<p><a href="/america/photos/{build_website.photo_slug(name)}/">Manifest</a></p>')

    def test_partially_encoded_links_resolve_for_links_and_images(self):
        source = '../../media/SophieJoseph/1912 - Ship, later name.jpg'
        mapping = {source: '/america/photos/ship/'}
        url = quote(source, safe='/,')
        _, rendered = build_website.markdown(f'[Ship]({url})\n\n![Ship]({url})', mapping)
        self.assertIn('href="/america/photos/ship/"', rendered)
        self.assertIn('src="/america/photos/ship/"', rendered)

    def test_related_collection_publishes_only_selected_images(self):
        from PIL import Image
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / 'main').mkdir()
            photos = root / 'media/Ted'
            photos.mkdir(parents=True)
            name = '1936 - Correction.jpg'
            Image.new('RGB', (40, 20), 'white').save(photos / name)
            (photos / 'Unselected.jpg').write_bytes(b'not an image')
            config = {'collections': {
                'america': {'directory': 'main'},
                'ted': {'directory': 'media/Ted', 'source_prefix': 'media/Ted',
                        'america_related': True, 'files': [name]},
            }}
            output = root / 'dist'
            with patch.object(build_website, 'ROOT', root), patch.object(build_website, 'CONFIG', config), patch.object(build_website, 'DIST', output):
                mapping = build_website.america_link_map()
            with patch.object(build_website, 'DIST', output):
                links = build_website.image_gallery(
                    photos, 'assets/photos/ted', 'Ted', 'america/photos/ted/index.html',
                    convert=True, detail_pages=True, filenames=[name],
                )
                with self.assertRaisesRegex(FileNotFoundError, 'Selected photo is missing'):
                    build_website.image_gallery(photos, 'assets/test', 'Ted', 'test/index.html',
                                                filenames=['Missing.jpg'])
            self.assertEqual(mapping['../../media/Ted/' + name], links[name])
            self.assertEqual(len(links), 1)
            self.assertNotIn('../../media/Ted/Unselected.jpg', mapping)
            self.assertTrue((output / links[name].strip('/') / 'index.html').is_file())
            page = (output / links[name].strip('/') / 'index.html').read_text(encoding='utf-8')
            self.assertIn('href="/america/photos/ted/">All photos', page)

    def test_display_captions_preserve_photo_routes_and_scan_resolution(self):
        from PIL import Image
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            photos = root / 'photos'
            photos.mkdir()
            name = 'Original scan.tif'
            Image.new('RGB', (1800, 100), 'white').save(photos / name)
            output = root / 'dist'
            with patch.object(build_website, 'DIST', output):
                mapping = build_website.image_gallery(
                    photos, 'assets/scans', 'Scans', 'america/photos/index.html',
                    convert=True, detail_pages=True,
                    photo_captions={name: 'Readable <caption>'},
                    photo_notes={name: 'An uncertain & preserved account'},
                )
            self.assertEqual(mapping[name], f'/america/photos/{build_website.photo_slug(name)}/')
            detail = (output / mapping[name].strip('/') / 'index.html').read_text(encoding='utf-8')
            self.assertIn('Readable &lt;caption&gt;', detail)
            self.assertIn('Original scan.tif', detail)
            self.assertIn('An uncertain &amp; preserved account', detail)
            self.assertIn('Open full-size image', detail)
            self.assertIn('Return to the America story', detail)
            with Image.open(next((output / 'assets/scans').glob('*.jpg'))) as image:
                self.assertEqual(image.size, (1800, 100))

    def test_gallery_description_renders_before_photo_grid(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            photos = root / 'photos'
            photos.mkdir()
            output = root / 'dist'
            description = '<p>Explore <a href="https://muszyna.pl/">Muszyna</a> and <a href="https://www.youtube.com/@muszynatv">Muszyna.TV</a>.</p>'
            with patch.object(build_website, 'DIST', output):
                build_website.image_gallery(photos, 'assets/photos/muszyna', 'Pictures from Muszyna',
                                            'photos/index.html', description_html=description)
            page = (output / 'photos/index.html').read_text(encoding='utf-8')
            self.assertIn(description, page)
            self.assertLess(page.index(description), page.index('<div class="media-grid'))

    def test_legacy_alias_requires_existing_destination(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            config = {'legacy_photo_urls': {'09': 'Census.jpg'}}
            with patch.object(build_website, 'DIST', root), patch.object(build_website, 'CONFIG', config):
                with self.assertRaises(FileNotFoundError):
                    build_website.build_legacy_photo_links()
                destination = root / 'america/photos' / build_website.photo_slug('Census.jpg')
                destination.mkdir(parents=True)
                (destination / 'index.html').write_text('photo')
                build_website.build_legacy_photo_links()
                self.assertIn(build_website.photo_slug('Census.jpg'), (root / 'america/photos/09/index.html').read_text())

    def test_photo_navigation_stays_in_its_gallery(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            photos = root / 'photos'
            photos.mkdir()
            names = ['01.jpg', '02.jpg', '03.jpg']
            for name in names:
                (photos / name).write_bytes(b'image')
            output = root / 'dist'
            for route in ['photos', 'america/photos']:
                with self.subTest(route=route), patch.object(build_website, 'DIST', output):
                    first_photo = '03.jpg' if route == 'photos' else None
                    ordered = ['03.jpg', '01.jpg', '02.jpg'] if first_photo else names
                    links = build_website.image_gallery(photos, f'assets/{route}', 'Photos',
                                                         f'{route}/index.html', detail_pages=True,
                                                         first_photo=first_photo)
                    self.assertEqual(list(links), ordered)
                    pages = [(output / route / build_website.photo_slug(name) / 'index.html')
                             .read_text(encoding='utf-8') for name in ordered]
                    for content in pages:
                        self.assertIn(f'<a href="/{route}/">All photos</a>', content)
                    self.assertIn(f'<a href="{links[ordered[-1]]}" rel="prev">Previous</a>', pages[0])
                    self.assertIn(f'<a href="{links[ordered[1]]}" rel="next">Next</a>', pages[0])
                    self.assertIn(f'<a href="{links[ordered[0]]}" rel="prev">Previous</a>', pages[1])
                    self.assertIn(f'<a href="{links[ordered[2]]}" rel="next">Next</a>', pages[1])
                    self.assertIn(f'<a href="{links[ordered[0]]}" rel="next">Next</a>', pages[2])

    def test_link_check_handles_encoded_files_and_missing_targets(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / 'my photo.jpg').write_bytes(b'image')
            page = root / 'index.html'
            page.write_text('<img src="/my%20photo.jpg"><a href="https://example.com">Remote</a>')
            self.assertEqual(website.check_links(root), 1)
            page.write_text('<img src="/missing.jpg">')
            with self.assertRaisesRegex(ValueError, 'missing.jpg'):
                website.check_links(root)

    def test_staging_rejects_stale_build_before_changing_destination(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            checkout = root / 'site'
            (checkout / '.openai').mkdir(parents=True)
            (checkout / '.openai/hosting.json').write_text(json.dumps({'project_id': 'test', 'static': {'directory': 'dist'}}))
            (checkout / 'dist').mkdir()
            (checkout / 'dist/index.html').write_text('existing')
            config = root / 'site.json'
            config.write_text('{"project_id":"test"}')
            output = root / 'output'
            output.mkdir()
            (output / 'build.json').write_text('{"input_sha256":"old"}')
            with patch.object(website, 'CONFIG_PATH', config), patch.object(website, 'OUTPUT', output), patch.object(website, 'input_digest', return_value='new'):
                with self.assertRaisesRegex(ValueError, 'stale'):
                    website.stage(checkout)
            self.assertEqual((checkout / 'dist/index.html').read_text(), 'existing')

    def test_production_staging_contains_code_but_no_public_content(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            static = root / 'preview'
            static.mkdir()
            original = '<html><body>Protected family content</body></html>'
            (static / 'index.html').write_text(original, encoding='utf-8')
            checkout = root / 'site'
            (checkout / '.openai').mkdir(parents=True)
            visitor_access.stage_gateway(checkout, static, {'project_id': 'test', 'static': {'directory': 'dist'}})
            hosting = json.loads((checkout / '.openai/hosting.json').read_text())
            self.assertNotIn('static', hosting)
            self.assertEqual(hosting['d1'], 'DB')
            self.assertEqual(hosting['r2'], 'BUCKET')
            self.assertFalse((checkout / 'dist/index.html').exists())
            worker = (checkout / 'dist/server/index.js').read_text()
            self.assertNotIn('Protected family content', worker)
            self.assertNotIn('email.csv', worker)
            self.assertIn('export default createGateway(', worker)
            # Preview bytes remain unchanged and contain no identification form or script.
            self.assertEqual((static / 'index.html').read_text(), original)
            self.assertEqual((checkout / 'archive-assets/index.html').read_text(), original)

    def test_private_csv_import_validates_without_publishing_rows(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'visitors.csv'
            path.write_text('Name,Email Address\nJózef, FAMILY@example.test \n', encoding='utf-8')
            self.assertEqual(visitor_access.load_visitors(path), [{'name': 'Józef', 'email': 'family@example.test'}])
            path.write_text('Name,Email Address\nOne,a@example.test\nTwo,A@example.test\n', encoding='utf-8')
            with self.assertRaisesRegex(ValueError, 'Duplicate email at visitor CSV row 3'):
                visitor_access.load_visitors(path)

    def test_production_contact_links_use_archive_owner_address_without_changing_preview(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            static = root / 'preview'
            static.mkdir()
            original = '<a href="mailto:owner@example.test">Comments</a>'
            (static / 'index.html').write_text(original)
            checkout = root / 'site'
            (checkout / '.openai').mkdir(parents=True)
            visitor_access.stage_gateway(checkout, static, {'project_id': 'test'})
            self.assertIn('<a href="mailto:rekarpyrce@gmail.com">Contact the archive owner</a>',
                          (checkout / 'archive-assets/index.html').read_text())
            self.assertEqual((static / 'index.html').read_text(), original)


if __name__ == '__main__':
    unittest.main()

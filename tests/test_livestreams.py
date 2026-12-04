import unittest

from app.markt.livestreams import seite_auswerten


class LivestreamTest(unittest.TestCase):
    def test_live(self):
        html = ('<link rel="canonical" href="https://www.youtube.com/watch?v=QB5BNdBFujE">'
                '<meta name="title" content="Bloomberg &amp; Co Live">"isLive":true "playableInEmbed":true')
        d = seite_auswerten(html)
        self.assertTrue(d["live"])
        self.assertEqual(d["video"], "QB5BNdBFujE")
        self.assertEqual(d["titel"], "Bloomberg & Co Live")
        self.assertTrue(d["einbettbar"])

    def test_nicht_live(self):
        html = '<link rel="canonical" href="https://www.youtube.com/channel/UCYxRlFDqcWM4y7FfpiAN3KQ">'
        self.assertFalse(seite_auswerten(html)["live"])

    def test_angekuendigt_zaehlt_nicht(self):
        html = ('<link rel="canonical" href="https://www.youtube.com/watch?v=QB5BNdBFujE">'
                '"isLive":true "isUpcoming":true')
        self.assertFalse(seite_auswerten(html)["live"])

    def test_nicht_einbettbar(self):
        html = ('<link rel="canonical" href="https://www.youtube.com/watch?v=QB5BNdBFujE">'
                '"isLive":true "playableInEmbed":false')
        self.assertFalse(seite_auswerten(html)["einbettbar"])


if __name__ == "__main__":
    unittest.main()

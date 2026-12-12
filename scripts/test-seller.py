from pathlib import Path
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "sdk"))
from paygate import Seller


class TestSeller(unittest.TestCase):
    def test_guards_and_requests(self):
        key = "pk_live_" + "a" * 64
        with self.assertRaises(ValueError):
            Seller("mainnet", key)
        seller = Seller("testnet", key)
        operation = "36fb313b-c571-4616-b551-019e8a66b7ef"
        with patch.object(seller, "_request") as send:
            with self.assertRaises(ValueError):
                seller.sandbox(operation, 1, {}, approve_request=False)
            with self.assertRaises(ValueError):
                seller.get("../other")
            send.assert_not_called()
            seller.publication(operation, 2, "pause")
            send.assert_called_once_with("POST", "/" + operation + "/pause", {"revision": 2})


if __name__ == "__main__":
    unittest.main()

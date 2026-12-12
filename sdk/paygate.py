"""PayGate402 testnet seller client. No external dependencies. Python 3.11+."""
import json
import re
from urllib.error import HTTPError
from urllib.request import HTTPRedirectHandler, Request, build_opener
from uuid import UUID


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class Seller:
    def __init__(self, environment, api_key):
        if environment != "testnet" or not re.fullmatch(r"pk_live_[0-9a-f]{64}", api_key):
            raise ValueError("Supply a testnet workspace key")
        self._key = api_key
        self._client = build_opener(NoRedirect)

    def _request(self, method, suffix="", payload=None):
        request = Request(
            "https://paygate402.com/api/seller/v1/operations" + suffix,
            data=None if payload is None else json.dumps(payload).encode(),
            method=method,
            headers={"Authorization": "Bearer " + self._key, "Content-Type": "application/json"},
        )
        try:
            with self._client.open(request, timeout=30) as response:
                return json.load(response)
        except HTTPError as error:
            raise RuntimeError(f"Seller API returned {error.code}. Check status before retrying.") from None

    def list(self):
        return self._request("GET")

    def get(self, operation_id, resource=""):
        if resource not in ("", "/activity", "/discovery", "/webhook"):
            raise ValueError("Unknown resource")
        return self._request("GET", "/" + str(UUID(operation_id)) + resource)

    def import_operation(self, document, method, path):
        return self._request("POST", "/import", {"document": document, "method": method, "path": path})

    def draft(self, config, auth=None):
        body = {"config": config}
        if auth:
            body["auth"] = auth
        return self._request("POST", "", body)

    def price(self, operation_id, revision, price):
        return self._request("PATCH", "/" + str(UUID(operation_id)) + "/price",
                             {"revision": revision, "price": price})

    def sandbox(self, operation_id, revision, sample, *, approve_request):
        if approve_request is not True:
            raise ValueError("Approve the actual upstream request")
        return self._request("POST", "/" + str(UUID(operation_id)) + "/test",
                             {"revision": revision, "input": sample})

    def publication(self, operation_id, revision, action):
        if action not in ("publish", "pause"):
            raise ValueError("Select publish or pause")
        return self._request("POST", "/" + str(UUID(operation_id)) + "/" + action, {"revision": revision})

class Problem(Exception):
    def __init__(self, status: int, code: str, message: str) -> None:
        super().__init__(code)
        self.status = status
        self.code = code
        self.message = message


def inaccessible() -> Problem:
    return Problem(404, "not_found", "This resource is unavailable.")


def unauthenticated() -> Problem:
    return Problem(401, "invalid_session", "Sign in again to continue.")


def identity_unavailable() -> Problem:
    return Problem(503, "identity_unavailable", "Identity verification is unavailable.")
